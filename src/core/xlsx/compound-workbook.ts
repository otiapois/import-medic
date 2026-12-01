const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const free = 0xffffffff;
const end = 0xfffffffe;
const fatSector = 0xfffffffd;
const difatSector = 0xfffffffc;
const maximumBytes = 16 * 1024 * 1024;
const utf16 = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true });
const invalid = (): never => { throw new Error('invalid-xls'); };

export function isCompoundWorkbook(bytes: Uint8Array): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

const dataView = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function readUint32s(bytes: Uint8Array): Uint32Array {
  const view = dataView(bytes);
  return Uint32Array.from({ length: bytes.length / 4 }, (_, index) => view.getUint32(index * 4, true));
}

/** Reads the root Workbook stream of an MS-CFB file. Other streams never become workbook input. */
export function readCompoundWorkbook(bytes: Uint8Array): Uint8Array {
  if (!isCompoundWorkbook(bytes) || bytes.length < 512 || bytes.length > maximumBytes) invalid();
  const header = dataView(bytes);
  const version = header.getUint16(26, true);
  const shift = header.getUint16(30, true);
  if ((version !== 3 && version !== 4) || shift !== (version === 3 ? 9 : 12) ||
      header.getUint16(28, true) !== 0xfffe || header.getUint16(32, true) !== 6 ||
      header.getUint32(56, true) !== 4096) invalid();
  const sectorSize = 2 ** shift;
  const sectorCount = bytes.length / sectorSize - 1;
  if (!Number.isInteger(sectorCount) || sectorCount < 2) invalid();
  const sector = (id: number) => bytes.subarray((id + 1) * sectorSize, (id + 2) * sectorSize);
  const owned = new Set<number>();
  function claim(id: number) {
    if (id >= sectorCount || owned.has(id)) invalid();
    owned.add(id);
  }
  const fatCount = header.getUint32(44, true);
  const difatCount = header.getUint32(72, true);
  const directoryCount = header.getUint32(40, true);
  const miniFatCount = header.getUint32(64, true);
  if (!fatCount || fatCount + difatCount > sectorCount ||
      (version === 3 ? directoryCount !== 0 : !directoryCount || directoryCount > sectorCount) ||
      miniFatCount > sectorCount) invalid();
  const fatIds: number[] = [];
  const difatIds: number[] = [];
  function addFat(id: number) {
    if (id === free) return;
    if (fatIds.length >= fatCount) invalid();
    claim(id);
    fatIds.push(id);
  }
  for (let position = 76; position < 512; position += 4) addFat(header.getUint32(position, true));
  let nextDifat = header.getUint32(68, true);
  for (let index = 0; index < difatCount; index++) {
    claim(nextDifat);
    difatIds.push(nextDifat);
    const table = dataView(sector(nextDifat));
    for (let i = 0; i < sectorSize - 4; i += 4) addFat(table.getUint32(i, true));
    nextDifat = table.getUint32(sectorSize - 4, true);
  }
  if (fatIds.length !== fatCount || (nextDifat !== end && !(difatCount === 0 && nextDifat === free))) invalid();
  const fat = new Uint32Array(fatCount * sectorSize / 4);
  for (const [index, id] of fatIds.entries()) fat.set(readUint32s(sector(id)), index * sectorSize / 4);
  if (fat.length < sectorCount || fatIds.some(id => fat[id] !== fatSector) ||
      difatIds.some(id => fat[id] !== difatSector)) invalid();

  function chain(first: number, expected?: number, table: Uint32Array = fat, claimed = owned, limit = sectorCount): number[] {
    const result: number[] = [];
    for (let id = first; id !== end; id = table[id]!) {
      if (id >= limit || id >= table.length || claimed.has(id) || (expected !== undefined && result.length >= expected)) invalid();
      claimed.add(id);
      result.push(id);
    }
    if (expected !== undefined && result.length !== expected) invalid();
    return result;
  }
  function joinSectors(ids: readonly number[], get: (id: number) => Uint8Array, size: number, width: number) {
    const data = new Uint8Array(size);
    for (const [index, id] of ids.entries()) {
      const start = index * width;
      const length = Math.min(width, size - start);
      const piece = get(id);
      if (piece.length < length) invalid();
      data.set(piece.subarray(0, length), start);
    }
    return data;
  }

  const directoryIds = chain(header.getUint32(48, true), version === 4 ? directoryCount : undefined);
  if (!directoryIds.length) invalid();
  const directory = joinSectors(directoryIds, sector, directoryIds.length * sectorSize, sectorSize);
  const entries = dataView(directory);
  function entry(id: number) {
    const at = id * 128;
    if (at >= directory.length) invalid();
    const length = entries.getUint16(at + 64, true);
    if (length < 2 || length > 64 || length % 2 || entries.getUint16(at + length - 2, true) !== 0) invalid();
    let name: string;
    try {
      name = utf16.decode(directory.subarray(at, at + length - 2));
    } catch {
      return invalid();
    }
    if (!name || name.includes('\0')) invalid();
    const size = entries.getUint32(at + 120, true);
    if (size > maximumBytes || (version === 4 && entries.getUint32(at + 124, true) !== 0)) invalid();
    return { name: name.toLowerCase(), type: entries.getUint8(at + 66),
      left: entries.getUint32(at + 68, true), right: entries.getUint32(at + 72, true),
      child: entries.getUint32(at + 76, true), first: entries.getUint32(at + 116, true), size };
  }
  const root = entry(0);
  if (root.type !== 5 || root.left !== free || root.right !== free) invalid();
  const pending = [root.child];
  const visited = new Set<number>([0]);
  const names = new Set<string>();
  let workbook: ReturnType<typeof entry> | undefined;
  while (pending.length) {
    const id = pending.pop()!;
    if (id === free) continue;
    if (visited.has(id)) invalid();
    visited.add(id);
    const item = entry(id);
    if ((item.type !== 1 && item.type !== 2) || names.has(item.name)) invalid();
    names.add(item.name);
    pending.push(item.left, item.right);
    if (item.type === 2 && (item.name === 'workbook' || item.name === 'book')) {
      if (workbook) invalid();
      workbook = item;
    }
  }
  if (names.has('encryptedpackage') || names.has('encryptioninfo')) throw new Error('encrypted-workbook');
  if (names.has('_vba_project_cur') || !workbook) throw new Error('unsupported-xls');
  if (!workbook.size) invalid();
  if (workbook.size >= 4096) {
    return joinSectors(chain(workbook.first, Math.ceil(workbook.size / sectorSize)), sector, workbook.size, sectorSize);
  }
  if (!miniFatCount || !root.size) invalid();
  const miniFatIds = chain(header.getUint32(60, true), miniFatCount);
  const miniFat = readUint32s(joinSectors(miniFatIds, sector, miniFatCount * sectorSize, sectorSize));
  const stream = joinSectors(chain(root.first, Math.ceil(root.size / sectorSize)), sector, root.size, sectorSize);
  const miniIds = chain(workbook.first, Math.ceil(workbook.size / 64), miniFat, new Set(), Math.ceil(root.size / 64));
  return joinSectors(miniIds, id => stream.subarray(id * 64, (id + 1) * 64), workbook.size, 64);
}
