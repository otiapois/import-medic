const free = 0xffffffff;
const end = 0xfffffffe;

function concatenate(...arrays: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(arrays.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of arrays) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function numbers(width: 2 | 4, ...values: number[]): Uint8Array {
  const data = new Uint8Array(values.length * width);
  const view = new DataView(data.buffer);
  for (const [index, value] of values.entries()) {
    if (width === 2) view.setUint16(index * width, value, true);
    else view.setUint32(index * width, value, true);
  }
  return data;
}

function wide(text: string): Uint8Array {
  const result = new Uint8Array(text.length * 2);
  const view = new DataView(result.buffer);
  for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i), true);
  return result;
}

function biff(id: number, body: Uint8Array = new Uint8Array(0)): Uint8Array {
  return concatenate(numbers(2, id, body.length), body);
}

function start(type: number) {
  return biff(0x0809, concatenate(numbers(2, 0x0600, type, 0x0dbb, 0x07cc), numbers(4, 0x41, 0x06)));
}

function label(row: number, column: number, value: string) {
  return biff(0x0204, concatenate(numbers(2, row, column, 0, value.length), Uint8Array.of(1), wide(value)));
}

function rk(row: number, column: number, value: number, style = 0) {
  return biff(0x027e, concatenate(numbers(2, row, column, style), numbers(4, (value << 2) | 2)));
}

function xfs(format: number) {
  const body = new Uint8Array(20);
  new DataView(body.buffer).setUint16(2, format, true);
  return biff(0x00e0, body);
}

function compound(stream: Uint8Array, mini: boolean, encryptedPackage: boolean, version: 3 | 4) {
  const sectorSize = version === 3 ? 512 : 4096;
  const streamLength = mini ? stream.length : Math.max(stream.length, 4096);
  const poolCount = Math.ceil(streamLength / sectorSize);
  const first = mini ? 3 : 2;
  const bytes = new Uint8Array((1 + first + poolCount) * sectorSize);
  bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const view = new DataView(bytes.buffer);
  const short = (at: number, value: number) => view.setUint16(at, value, true);
  const long = (at: number, value: number) => view.setUint32(at, value, true);
  short(24, 62);
  short(26, version);
  short(28, 0xfffe);
  short(30, version === 3 ? 9 : 12);
  short(32, 6);
  long(40, version === 3 ? 0 : 1);
  long(44, 1);
  long(48, 1);
  long(56, 4096);
  long(60, mini ? 2 : end);
  long(64, mini ? 1 : 0);
  long(68, end);
  bytes.fill(255, 76, 512);
  bytes.fill(255, sectorSize, sectorSize * 2);
  long(76, 0);
  long(sectorSize, 0xfffffffd);
  long(sectorSize + 4, end);
  if (mini) long(sectorSize + 8, end);
  for (let i = 0; i < poolCount; i++) long(sectorSize + (first + i) * 4, i === poolCount - 1 ? end : first + i + 1);
  function directory(index: number, name: string, type: number, child: number, firstSector: number, size: number) {
    const base = sectorSize * 2 + index * 128;
    bytes.set(wide(name), base);
    short(base + 64, (name.length + 1) * 2);
    bytes[base + 66] = type;
    bytes[base + 67] = 1;
    long(base + 68, free);
    long(base + 72, free);
    long(base + 76, child);
    long(base + 116, firstSector);
    long(base + 120, size);
  }
  directory(0, 'Root Entry', 5, 1, mini ? first : end, mini ? poolCount * sectorSize : 0);
  directory(1, encryptedPackage ? 'EncryptedPackage' : 'Workbook', 2, free, mini ? 0 : first, streamLength);
  if (mini) {
    const miniFatAt = sectorSize * 3;
    bytes.fill(255, miniFatAt, miniFatAt + sectorSize);
    const count = Math.ceil(streamLength / 64);
    for (let i = 0; i < count; i++) long(miniFatAt + i * 4, i === count - 1 ? end : i + 1);
  }
  bytes.set(stream, (first + 1) * sectorSize);
  return bytes;
}

/** A synthetic, local BIFF8 file with four named sheets and a split shared string. */
export function legacySupplierWorkbook({ mini = true, filePass = false, encryptedPackage = false, risky = false, damagedText = false,
  version = 3 as 3 | 4 } = {}) {
  const names = ['说明', 'Catalog', 'Warehouse', 'Rates'];
  const states = [0, 0, 1, 2];
  const sheets = [
    concatenate(start(0x0010), label(0, 0, 'Supplier notes'), label(1, 0, 'Prices are on Catalog'), biff(0x000a)),
    concatenate(start(0x0010),
      ...['Handle', 'Title', 'Variant SKU', 'Variant Price'].map((value, column) => label(0, column, value)),
      label(1, 0, 'gear'), label(1, 1, 'Gear 齿轮'),
      biff(0x00fd, concatenate(numbers(2, 1, 2, 0), numbers(4, 0))),
      biff(0x027e, concatenate(numbers(2, 1, 3, 0), numbers(4, (1995 << 2) | 3))),
      label(3, 0, 'wheel'), label(3, 1, 'Wheel'), rk(3, 2, 124, 1),
      risky ? biff(0x0006, concatenate(numbers(2, 3, 3, 0), new Uint8Array(14), numbers(2, 3), Uint8Array.of(0x1e, 1, 0))) :
        biff(0x027e, concatenate(numbers(2, 3, 3, 0), numbers(4, (1205 << 2) | 3))),
      biff(0x000a)),
    concatenate(start(0x0010), label(0, 0, 'Location'), label(1, 0, damagedText ? '北\ud800' : '北仓'), biff(0x000a)),
    concatenate(start(0x0010), label(0, 0, 'FX'), rk(1, 0, -27), biff(0x000a)),
  ];
  const globals = (positions: readonly number[]) => concatenate(start(0x0005),
    ...(filePass ? [biff(0x002f, numbers(2, 0, 0, 0))] : []),
    xfs(0),
    biff(0x041e, concatenate(numbers(2, 164, 5), Uint8Array.of(1), wide('00000'))),
    xfs(164),
    ...names.map((name, index) => biff(0x0085, concatenate(numbers(4, positions[index]!),
      Uint8Array.of(states[index]!, 0, name.length, 1), wide(name)))),
    biff(0x00fc, concatenate(numbers(4, 1, 1), numbers(2, 5), Uint8Array.of(0, 48))),
    biff(0x003c, concatenate(Uint8Array.of(1), wide('0123'))),
    biff(0x000a));
  let position = globals([0, 0, 0, 0]).length;
  const positions = sheets.map(sheet => {
    const offset = position;
    position += sheet.length;
    return offset;
  });
  return compound(concatenate(globals(positions), ...sheets), mini, encryptedPackage, version);
}
