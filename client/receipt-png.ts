const density = 11_811; // 300 dpi in pixels per meter.
const chunkType = 'pHYs';

function checksum(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function receiptPng(source: string): Blob {
  const png = Uint8Array.from(atob(source.split(',')[1]), (character) => character.charCodeAt(0));
  const view = new DataView(png.buffer);
  const physical = new Uint8Array(21);
  const chunk = new DataView(physical.buffer);
  chunk.setUint32(0, 9);
  physical.set(new TextEncoder().encode(chunkType), 4);
  chunk.setUint32(8, density);
  chunk.setUint32(12, density);
  physical[16] = 1;
  chunk.setUint32(17, checksum(physical.subarray(4, 17)));

  const chunks = [png.subarray(0, 8)];
  for (let offset = 8; offset < png.length;) {
    const end = offset + 12 + view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    if (type !== chunkType) chunks.push(png.subarray(offset, end));
    if (type === 'IHDR') chunks.push(physical);
    offset = end;
  }
  return new Blob(chunks, { type: 'image/png' });
}
