// Loaded in the isolated content-script world. No remote code or ZIP dependency.
globalThis.AccioImages ??= (() => {
  const limit = 256 * 1024 * 1024;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

  function format(bytes) {
    const head = decoder.decode(bytes.subarray(0, 1024));
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
    if (bytes[0] === 137 && head.slice(1, 4) === 'PNG') return 'png';
    if (/^GIF8[79]a/.test(head)) return 'gif';
    const brand = decoder.decode(bytes.subarray(4, 12));
    if (head.startsWith('RIFF') && brand.endsWith('WEBP')) return 'webp';
    if (/^ftyp(avis|avif)/.test(brand)) return 'avif';
    if (/^ftyp(heic|heix|mif1)/.test(brand)) return 'heic';
    if (/^BM/.test(head)) return 'bmp';
    if (/^(II\*\0|MM\0\*)/.test(head)) return 'tif';
    if (/^\s*</.test(head)) {
      const xml = decoder.decode(bytes.subarray(0, 65536));
      const preamble = /\s*(?:<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE svg[^>]*>)/iy;
      let pos = 0;
      while (preamble.test(xml)) pos = preamble.lastIndex;
      if (/^\s*<svg[\s/>]/i.test(xml.slice(pos))) return 'svg';
    }
    if (bytes.length >= 44 && view(bytes).getUint32(40, true) === 0x464d4520) return 'emf';
    if (bytes.length >= 4 && view(bytes).getUint32(0, true) === 0x9ac6cdd7) return 'wmf';
    return null;
  }

  // Bound decompression even when an entry lies about its uncompressed size.
  async function read(stream, max = limit) {
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
      size += chunk.length;
      if (size > max) throw new RangeError();
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }

  const table = Uint32Array.from({length: 256}, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });

  function crc32(bytes) {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return ~crc >>> 0;
  }

  // Read the central directory so entries using trailing data descriptors work too.
  async function extract(bytes, progress, onSkip) {
    const data = view(bytes);
    const word = i => data.getUint16(i, true);
    const long = i => data.getUint32(i, true);
    const invalid = () => { throw new Error('Invalid PPTX'); };
    let end = bytes.length - 22;
    const min = Math.max(0, end - 65535);
    while (end >= min && (long(end) !== 0x06054b50 || end + 22 + word(end + 20) !== bytes.length)) end--;
    if (end < min || long(end + 4) || word(end + 8) !== word(end + 10)) invalid();
    let at = long(end + 16);
    if (at + long(end + 12) !== end) invalid();
    const files = [];
    let total = 0;
    let presentation = false;
    for (let i = 0; i < word(end + 10); i++) {
      if (at + 46 > end || long(at) !== 0x02014b50) invalid();
      const name = decoder.decode(bytes.subarray(at + 46, at + 46 + word(at + 28)));
      const next = at + 46 + word(at + 28) + word(at + 30) + word(at + 32);
      if (name === 'ppt/presentation.xml') presentation = true;
      if (/^ppt\/media\/[^/]+\.(png|jpe?g|gif|bmp|webp|tiff?|svg|heic|avif|emf|wmf)$/i.test(name)) {
        const local = long(at + 42);
        const size = long(at + 24);
        total += size;
        if (total > limit || files.length >= 10000) throw new RangeError();
        if (local + 30 > long(end + 16) || long(local) !== 0x04034b50 || word(at + 8) & 1) invalid();
        const start = local + 30 + word(local + 26) + word(local + 28);
        const stop = start + long(at + 20);
        if (stop > long(end + 16)) invalid();
        const method = word(at + 10);
        let image = bytes.subarray(start, stop);
        if (method === 8) {
          const stream = new Blob([image]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          image = await read(stream, size);
        } else if (method !== 0) invalid();
        if (image.length !== size || crc32(image) !== long(at + 16)) invalid();
        if (format(image)) {
          files.push(image);
          progress?.(files.length);
        } else {
          onSkip?.();
        }
      } else if (/^ppt\/media\/image[^/]*\.[^/]+$/i.test(name)) {
        onSkip?.();
      }
      at = next;
    }
    if (!presentation || at !== end) invalid();
    return files;
  }

  // Images are already compressed. Store the original bytes in a flat ZIP32 archive.
  function zip(files) {
    const parts = [];
    const directory = [];
    let offset = 0;
    let length = 0;
    if (files.length > 10000) throw new RangeError();
    files.forEach((bytes, index) => {
      const ext = format(bytes);
      if (!ext) throw new Error('Unknown image');
      const name = encoder.encode(`image-${String(index + 1).padStart(3, '0')}.${ext}`);
      const local = new Uint8Array(30);
      const header = view(local);
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(12, 33, true); // 1980-01-01
      header.setUint32(14, crc32(bytes), true);
      header.setUint32(18, bytes.length, true);
      header.setUint32(22, bytes.length, true);
      header.setUint16(26, name.length, true);
      const central = new Uint8Array(46);
      view(central).setUint32(0, 0x02014b50, true);
      view(central).setUint16(4, 20, true);
      central.set(local.subarray(4), 6);
      view(central).setUint32(42, offset, true);
      parts.push(local, name, bytes);
      directory.push(central, name);
      offset += 30 + name.length + bytes.length;
      length += 46 + name.length;
    });
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, length, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...directory, end], {type: 'application/zip'});
  }

  return {format, read, extract, zip, limit};
})();
