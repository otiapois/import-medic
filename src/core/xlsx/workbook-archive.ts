import { Inflate } from 'fflate';

const archiveSizeLimit = 16 * 1024 * 1024;
const expandedSizeLimit = 64 * 1024 * 1024;
const maxEntries = 512;
const encryptionFlags = 0x2041;
const supportedFlags = 0x080e;
export const validPartPath = /^(?:[A-Za-z0-9_.[\]-]+\/)*[A-Za-z0-9_.[\]-]+\/?$/;

export function invalidWorkbook(): never {
  throw new Error('invalid-xlsx');
}

interface ArchiveEntry {
  name: string;
  offset: number;
  end: number;
  data: Uint8Array;
  compression: number;
  size: number;
  checksum: number;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc;
});

function readEntry({ data, compression, size, checksum }: ArchiveEntry, retain: boolean): Uint8Array | undefined {
  const output = retain ? (compression === 0 ? data : new Uint8Array(size)) : undefined;
  let length = 0;
  let crc = 0xffffffff;
  const consume = (part: Uint8Array) => {
    if (part.length > size - length) invalidWorkbook();
    for (const byte of part) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    if (compression !== 0) output?.set(part, length);
    length += part.length;
  };

  if (compression === 0) {
    consume(data);
  } else {
    if (data.length < 2) invalidWorkbook();
    try {
      const inflater = new Inflate(consume);
      // Limit work between size checks even if the DEFLATE payload lies about its expansion.
      const chunkSize = 4096;
      for (let start = 0; start < data.length; start += chunkSize) {
        const end = Math.min(start + chunkSize, data.length);
        inflater.push(data.subarray(start, end), end === data.length);
      }
    } catch {
      invalidWorkbook();
    }
  }
  if (length !== size || ((crc ^ 0xffffffff) >>> 0) !== checksum) invalidWorkbook();
  return output;
}

export function unzipWorkbook(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < 22 || bytes.length > archiveSizeLimit || bytes[0] !== 0x50 || bytes[1] !== 0x4b) invalidWorkbook();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  let footer = bytes.length - 22;
  const firstFooter = Math.max(0, footer - 65_535);
  while (footer >= firstFooter && (u32(footer) !== 0x06054b50 || footer + 22 + u16(footer + 20) !== bytes.length)) footer--;
  if (footer < firstFooter || u16(footer + 4) !== 0 || u16(footer + 6) !== 0) invalidWorkbook();

  const entryCount = u16(footer + 10);
  const centralStart = u32(footer + 16);
  if (entryCount === 0 || entryCount > maxEntries || u16(footer + 8) !== entryCount || centralStart + u32(footer + 12) !== footer) invalidWorkbook();

  const entries: ArchiveEntry[] = [];
  const names = new Set<string>();
  let central = centralStart;
  let expandedSize = 0;
  for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
    if (central + 46 > footer || u32(central) !== 0x02014b50) invalidWorkbook();
    const flags = u16(central + 8);
    if (flags & encryptionFlags) throw new Error('encrypted-workbook');
    const compression = u16(central + 10);
    const checksum = u32(central + 16);
    const compressedSize = u32(central + 20);
    const size = u32(central + 24);
    const nameLength = u16(central + 28);
    const nameStart = central + 46;
    const nextCentral = nameStart + nameLength + u16(central + 30) + u16(central + 32);
    const local = u32(central + 42);
    if (nextCentral > footer || local + 30 > centralStart || u32(local) !== 0x04034b50) invalidWorkbook();
    const localFlags = u16(local + 6);
    if (localFlags & encryptionFlags) throw new Error('encrypted-workbook');
    expandedSize += size;
    if ((flags & ~supportedFlags) !== 0 || localFlags !== flags || u16(central + 34) !== 0 ||
      compression !== u16(local + 8) || (compression !== 0 && compression !== 8) ||
      (compression === 0 && compressedSize !== size) || expandedSize > expandedSizeLimit || u16(local + 26) !== nameLength) invalidWorkbook();

    const nameBytes = bytes.subarray(nameStart, nameStart + nameLength);
    const localNameStart = local + 30;
    const dataStart = localNameStart + nameLength + u16(local + 28);
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > centralStart || nameBytes.some((byte, index) => byte !== bytes[localNameStart + index])) invalidWorkbook();
    const name = new TextDecoder().decode(nameBytes);
    const key = name.toLowerCase();
    if (!validPartPath.test(name) || name.split('/').some(part => part === '.' || part === '..') ||
      names.has(key) || key.endsWith('vbaproject.bin')) invalidWorkbook();
    names.add(key);

    const descriptor = (flags & 8) !== 0;
    const checkLocal = (value: number, expected: number) => value === expected || (descriptor && value === 0);
    if (!checkLocal(u32(local + 14), checksum) || !checkLocal(u32(local + 18), compressedSize) ||
      !checkLocal(u32(local + 22), size)) invalidWorkbook();

    let end = dataEnd;
    if (descriptor) {
      const descriptorMatches = (offset: number) => offset + 12 <= centralStart && u32(offset) === checksum &&
        u32(offset + 4) === compressedSize && u32(offset + 8) === size;
      if (end + 16 <= centralStart && u32(end) === 0x08074b50 && descriptorMatches(end + 4)) end += 16;
      else if (descriptorMatches(end)) end += 12;
      else invalidWorkbook();
    }
    entries.push({ name, offset: local, end, data: bytes.subarray(dataStart, dataEnd), compression, size, checksum });
    central = nextCentral;
  }

  if (central !== footer) invalidWorkbook();
  let offset = 0;
  const xml = new Map<string, Uint8Array>();
  for (const entry of entries.sort((a, b) => a.offset - b.offset)) {
    if (entry.offset !== offset) invalidWorkbook();
    offset = entry.end;
    const content = readEntry(entry, /\.(?:xml|rels)$/i.test(entry.name));
    if (content) xml.set(entry.name, content);
  }
  if (offset !== centralStart) invalidWorkbook();
  return xml;
}
