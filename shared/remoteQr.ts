// Fixed version 3-L, byte mode and mask 0 for canonical IPv4 remote URLs.
const size = 29;
const dataCodewords = 55;
const parityCodewords = 15;

function multiply(left: number, right: number): number {
  let result = 0;
  while (right) {
    if (right & 1) result ^= left;
    right >>>= 1;
    left <<= 1;
    if (left & 0x100) left ^= 0x11d;
  }
  return result;
}

function parity(data: number[]): number[] {
  let generator = [1];
  let power = 1;
  for (let i = 0; i < parityCodewords; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j++) {
      next[j] ^= generator[j];
      next[j + 1] ^= multiply(generator[j], power);
    }
    generator = next;
    power = multiply(power, 2);
  }
  const result = new Array<number>(parityCodewords).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    for (let i = 0; i < parityCodewords; i++) result[i] ^= multiply(generator[i + 1], factor);
  }
  return result;
}

export type QrKind = 'remote' | 'chat' | 'stage';
const endpoints: Record<QrKind, { port: string; path: string }> = {
  remote: { port: '47836', path: '/remote' }, chat: { port: '47837', path: '/chat' }, stage: { port: '47836', path: '/stageview' },
};

export function remoteQrMatrix(value: string, kind: QrKind = 'remote'): boolean[][] {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Remote address is not a valid URL.'); }
  const octets = url.hostname.split('.');
  if (url.protocol !== 'http:' || url.username || url.password || url.port !== endpoints[kind].port ||
      url.pathname !== endpoints[kind].path || url.search || url.hash || url.href !== value ||
      octets.length !== 4 || octets.some((part) => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)) {
    throw new Error(`QR access supports only the local Presenter ${kind} address.`);
  }
  const bytes = Array.from(new TextEncoder().encode(value));
  if (bytes.length > 53) throw new Error('The remote address is too long for the QR code.');
  const bits: number[] = [];
  function append(value: number, count: number) {
    for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  append(4, 4);
  append(bytes.length, 8);
  for (const byte of bytes) append(byte, 8);
  for (let i = 0; i < 4 && bits.length < dataCodewords * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((sum, bit) => sum * 2 + bit, 0));
  while (data.length < dataCodewords) data.push(data.length % 2 === ((bits.length / 8) % 2) ? 0xec : 0x11);
  const stream = [...data, ...parity(data)].flatMap((byte) => Array.from({ length: 8 }, (_, bit) => (byte >>> (7 - bit)) & 1));
  const cells: (boolean | null)[][] = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null));
  function finder(cx: number, cy: number) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, distance = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) cells[y][x] = distance !== 2 && distance !== 4;
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  for (let i = 8; i < size - 8; i++) { cells[6][i] = i % 2 === 0; cells[i][6] = i % 2 === 0; }
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    cells[22 + dy][22 + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
  }
  // Version 3, error correction L, mask 0. The value includes the QR format mask.
  const format = 0x77c4;
  for (let i = 0; i < 15; i++) {
    const bit = Boolean((format >>> i) & 1);
    const vertical = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i;
    const horizontal = i < 8 ? size - i - 1 : i === 8 ? 7 : 14 - i;
    cells[vertical][8] = bit;
    cells[8][horizontal] = bit;
  }
  cells[size - 8][8] = true;
  let index = 0;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let row = 0; row < size; row++) {
      const y = upward ? size - 1 - row : row;
      for (let x = right; x >= right - 1; x--) {
        if (cells[y][x] !== null) continue;
        cells[y][x] = Boolean((stream[index++] ?? 0) ^ ((x + y) % 2 === 0 ? 1 : 0));
      }
    }
    upward = !upward;
  }
  return cells.map((row) => row.map((cell) => cell === true));
}
