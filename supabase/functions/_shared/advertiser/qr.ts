// supabase/functions/_shared/advertiser/qr.ts
// Zero-dependency ISO/IEC 18004 QR Code (Byte mode, Error Correction M, Versions 1..20)
// and lossless PNG encoder for Payvora Advertiser Telegram Bot deposit invoices.

// Galois Field GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

// [ecPerBlock, group1Blocks, group1DataCw, group2Blocks, group2DataCw] for EC Level M (Versions 1..20)
type RsSpec = readonly [number, number, number, number, number];
const EC_M_SPECS: readonly RsSpec[] = [
  [10, 1, 16, 0, 0],   // V1
  [16, 1, 28, 0, 0],   // V2
  [26, 1, 44, 0, 0],   // V3
  [18, 2, 32, 0, 0],   // V4
  [24, 2, 43, 0, 0],   // V5
  [16, 4, 27, 0, 0],   // V6
  [18, 4, 31, 0, 0],   // V7
  [22, 2, 38, 2, 39],  // V8
  [22, 3, 36, 2, 37],  // V9
  [26, 4, 43, 1, 44],  // V10
  [30, 1, 50, 4, 51],  // V11
  [22, 6, 36, 2, 37],  // V12
  [22, 8, 37, 1, 38],  // V13
  [24, 4, 40, 5, 41],  // V14
  [24, 5, 41, 5, 42],  // V15
  [28, 7, 45, 3, 46],  // V16
  [28, 10, 46, 1, 47], // V17
  [26, 9, 43, 4, 44],  // V18
  [26, 3, 44, 11, 45], // V19
  [26, 3, 41, 13, 42], // V20
];

const ALIGNMENT_POSITIONS: readonly (readonly number[])[] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90],
];

// BCH(15,5) format bits for EC Level M (00) + mask 0..7, pre-XORed with 0x5412
const FORMAT_INFO_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
];

function computeVersionInfoBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12);
    }
  }
  return (version << 12) | rem;
}

function appendBits(buf: number[], value: number, len: number) {
  for (let i = len - 1; i >= 0; i--) {
    buf.push((value >>> i) & 1);
  }
}

function chooseVersionForBytes(byteLen: number): number {
  for (let v = 1; v <= 20; v++) {
    const [, g1b, g1d, g2b, g2d] = EC_M_SPECS[v - 1];
    const totalDataBytes = g1b * g1d + g2b * g2d;
    const countBits = v <= 9 ? 8 : 16;
    const headerBits = 4 + countBits;
    const neededBits = headerBits + byteLen * 8;
    if (neededBits <= totalDataBytes * 8) {
      return v;
    }
  }
  return -1;
}

function buildEncodedCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [ecPerBlock, g1b, g1d, g2b, g2d] = EC_M_SPECS[version - 1];
  const totalDataBytes = g1b * g1d + g2b * g2d;
  const bits: number[] = [];

  // Mode indicator 0100 (Byte)
  appendBits(bits, 0b0100, 4);
  // Character count indicator
  appendBits(bits, bytes.length, version <= 9 ? 8 : 16);
  // Data bytes
  for (let i = 0; i < bytes.length; i++) {
    appendBits(bits, bytes[i], 8);
  }
  // Terminator (up to 4 zero bits)
  const capBits = totalDataBytes * 8;
  const terminatorLen = Math.min(4, capBits - bits.length);
  for (let i = 0; i < terminatorLen; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  // Convert to bytes and add pad codewords 0xEC, 0x11
  const dataCodewords = new Uint8Array(totalDataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b];
    }
    dataCodewords[i] = val;
  }
  let padToggle = 0;
  for (let i = bits.length / 8; i < totalDataBytes; i++) {
    dataCodewords[i] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }

  // Split into RS blocks and compute EC codewords
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < g1b; b++) {
    const blk = dataCodewords.slice(offset, offset + g1d);
    offset += g1d;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }
  for (let b = 0; b < g2b; b++) {
    const blk = dataCodewords.slice(offset, offset + g2d);
    offset += g2d;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }

  // Interleave data codewords, then EC codewords
  const maxDataLen = Math.max(g1d, g2d);
  const totalOut = totalDataBytes + (g1b + g2b) * ecPerBlock;
  const interleaved = new Uint8Array(totalOut);
  let outIdx = 0;
  for (let col = 0; col < maxDataLen; col++) {
    for (const blk of dataBlocks) {
      if (col < blk.length) interleaved[outIdx++] = blk[col];
    }
  }
  for (let col = 0; col < ecPerBlock; col++) {
    for (const ec of ecBlocks) {
      interleaved[outIdx++] = ec[col];
    }
  }
  return interleaved;
}

function createQrMatrix(text: string): { size: number; modules: Uint8Array } | null {
  const utf8 = new TextEncoder().encode(text);
  if (utf8.length === 0) return null;

  const version = chooseVersionForBytes(utf8.length);
  if (version < 1) return null;

  const size = version * 4 + 17;
  const modules = new Uint8Array(size * size); // 0 = white, 1 = black
  const isFunc = new Uint8Array(size * size);

  const setFunc = (r: number, c: number, dark: boolean) => {
    const idx = r * size + c;
    modules[idx] = dark ? 1 : 0;
    isFunc[idx] = 1;
  };

  // Finder patterns + 1px white separator
  const drawFinder = (top: number, left: number) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const r = top + dy;
        const c = left + dx;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dy - 3), Math.abs(dx - 3));
        const dark = dist !== 2 && dist <= 3;
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFunc(6, i, dark);
    setFunc(i, 6, dark);
  }

  // Alignment patterns
  const alignCoords = ALIGNMENT_POSITIONS[version - 1];
  for (const rCenter of alignCoords) {
    for (const cCenter of alignCoords) {
      // Skip finder overlaps
      if (
        (rCenter <= 8 && cCenter <= 8) ||
        (rCenter <= 8 && cCenter >= size - 9) ||
        (rCenter >= size - 9 && cCenter <= 8)
      ) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dist = Math.max(Math.abs(dy), Math.abs(dx));
          setFunc(rCenter + dy, cCenter + dx, dist === 0 || dist === 2);
        }
      }
    }
  }

  // Reserve format info + dark module
  setFunc(size - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunc[8 * size + i] = 1;
      isFunc[i * size + 8] = 1;
    }
    if (i < 8) {
      isFunc[8 * size + (size - 1 - i)] = 1;
      if (i < 7) isFunc[(size - 1 - i) * size + 8] = 1;
    }
  }

  // Version info for v >= 7
  if (version >= 7) {
    const vBits = computeVersionInfoBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, dark);
      setFunc(c, r, dark);
    }
  }

  // Place data bits in zig-zag order
  const codewords = buildEncodedCodewords(utf8, version);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        const idx = row * size + col;
        if (!isFunc[idx] && bitIdx < totalBits) {
          const byteVal = codewords[bitIdx >>> 3];
          const bit = (byteVal >>> (7 - (bitIdx & 7))) & 1;
          modules[idx] = bit;
          bitIdx++;
        }
      }
    }
  }

  // Evaluate all 8 mask patterns and pick lowest penalty
  const maskCondition = (mask: number, r: number, c: number): boolean => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  };

  const applyFormat = (grid: Uint8Array, mask: number) => {
    const fBits = FORMAT_INFO_M[mask];
    // Copy 1: top-left around finder (MSB bit 14 at (8,0) -> LSB bit 0 at (0,8))
    for (let i = 0; i <= 5; i++) {
      grid[8 * size + i] = (fBits >>> (14 - i)) & 1;
    }
    grid[8 * size + 7] = (fBits >>> 8) & 1;
    grid[8 * size + 8] = (fBits >>> 7) & 1;
    grid[7 * size + 8] = (fBits >>> 6) & 1;
    for (let i = 0; i <= 5; i++) {
      grid[(5 - i) * size + 8] = (fBits >>> (5 - i)) & 1;
    }

    // Copy 2: bottom-left (bits 14..8) & top-right (bits 7..0)
    for (let i = 0; i <= 6; i++) {
      grid[(size - 1 - i) * size + 8] = (fBits >>> (14 - i)) & 1;
    }
    for (let i = 0; i <= 7; i++) {
      grid[8 * size + (size - 8 + i)] = (fBits >>> (7 - i)) & 1;
    }
  };

  const scorePenalty = (grid: Uint8Array): number => {
    let penalty = 0;
    // N1: runs of same color >= 5 in rows and cols
    for (let r = 0; r < size; r++) {
      let runColor = grid[r * size];
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        const val = grid[r * size + c];
        if (val === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = val;
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c++) {
      let runColor = grid[c];
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        const val = grid[r * size + c];
        if (val === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = val;
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    // N2: 2x2 same-color blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r * size + c];
        if (
          v === grid[r * size + c + 1] &&
          v === grid[(r + 1) * size + c] &&
          v === grid[(r + 1) * size + c + 1]
        ) {
          penalty += 3;
        }
      }
    }
    // N3: 1:1:3:1:1 finder-like ratio with 4 light modules on either side
    const matchFinderSeq = (seq: number[]): number => {
      let count = 0;
      for (let i = 0; i <= seq.length - 11; i++) {
        const p1 =
          seq[i] === 1 && seq[i + 1] === 0 && seq[i + 2] === 1 && seq[i + 3] === 1 &&
          seq[i + 4] === 1 && seq[i + 5] === 0 && seq[i + 6] === 1 &&
          seq[i + 7] === 0 && seq[i + 8] === 0 && seq[i + 9] === 0 && seq[i + 10] === 0;
        const p2 =
          seq[i] === 0 && seq[i + 1] === 0 && seq[i + 2] === 0 && seq[i + 3] === 0 &&
          seq[i + 4] === 1 && seq[i + 5] === 0 && seq[i + 6] === 1 && seq[i + 7] === 1 &&
          seq[i + 8] === 1 && seq[i + 9] === 0 && seq[i + 10] === 1;
        if (p1 || p2) count += 40;
      }
      return count;
    };
    const rowArr = new Array<number>(size);
    const colArr = new Array<number>(size);
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) {
        rowArr[j] = grid[i * size + j];
        colArr[j] = grid[j * size + i];
      }
      penalty += matchFinderSeq(rowArr) + matchFinderSeq(colArr);
    }
    // N4: dark module balance around 50%
    let darkCount = 0;
    for (let i = 0; i < grid.length; i++) darkCount += grid[i];
    const k = Math.floor(Math.abs(darkCount * 20 - grid.length * 10) / grid.length);
    penalty += k * 10;
    return penalty;
  };

  let bestMask = 0;
  let bestScore = Number.MAX_SAFE_INTEGER;
  let bestGrid = modules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = new Uint8Array(modules);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        if (!isFunc[idx] && maskCondition(mask, r, c)) {
          candidate[idx] ^= 1;
        }
      }
    }
    applyFormat(candidate, mask);
    const sc = scorePenalty(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestMask = mask;
      bestGrid = candidate;
    }
  }
  void bestMask;

  return { size, modules: bestGrid };
}

// ---------- Responsive Telegram Payment QR Card PNG Encoder (RGB 8-bit) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function uncompressedZlib(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + numBlocks * 5 + raw.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let pos = 2;
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = Math.min(maxBlock, raw.length - offset);
    const isFinal = b === numBlocks - 1 ? 1 : 0;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(offset, offset + len), pos);
    pos += len;
    offset += len;
  }
  const adler = adler32(raw);
  out[pos++] = (adler >>> 24) & 0xff;
  out[pos++] = (adler >>> 16) & 0xff;
  out[pos++] = (adler >>> 8) & 0xff;
  out[pos++] = adler & 0xff;
  return out;
}

async function compressZlib(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== "undefined") {
    try {
      const cs = new CompressionStream("deflate");
      const writer = cs.writable.getWriter();
      writer.write(raw);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      const compressed = new Uint8Array(buf);
      if (compressed.length > 0) return compressed;
    } catch {
      // Fall back to RFC 1950 stored-block zlib
    }
  }
  return uncompressedZlib(raw);
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(4 + 4 + data.length + 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

// Crisp 5x7 uppercase bitmap glyphs for Payvora QR card labels
const BITMAP_FONT_5X7: Record<string, readonly number[]> = {
  " ": [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  ",": [0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x08],
  ":": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  "-": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  "+": [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  "$": [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "|": [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  "•": [0x00, 0x00, 0x0c, 0x0c, 0x00, 0x00, 0x00],
};

function drawCenteredText(
  raw: Uint8Array,
  stride: number,
  width: number,
  height: number,
  text: string,
  centerY: number,
  scale: number,
  rgb: readonly [number, number, number]
) {
  const clean = text.toUpperCase().replace(/[^A-Z0-9.,:+/$()|• -]/g, " ");
  if (!clean) return;
  const charW = 5 * scale;
  const gap = Math.max(2, scale);
  const totalW = clean.length * charW + Math.max(0, clean.length - 1) * gap;
  const startX = Math.floor((width - totalW) / 2);
  const startY = Math.floor(centerY - (7 * scale) / 2);

  for (let idx = 0; idx < clean.length; idx++) {
    const ch = clean[idx];
    const glyph = BITMAP_FONT_5X7[ch] || BITMAP_FONT_5X7[" "];
    const gx = startX + idx * (charW + gap);
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (((bits >>> (4 - col)) & 1) === 0) continue;
        for (let sy = 0; sy < scale; sy++) {
          const py = startY + row * scale + sy;
          if (py < 0 || py >= height) continue;
          const rowBase = py * stride + 1;
          for (let sx = 0; sx < scale; sx++) {
            const px = gx + col * scale + sx;
            if (px < 0 || px >= width) continue;
            const p = rowBase + px * 3;
            raw[p] = rgb[0];
            raw[p + 1] = rgb[1];
            raw[p + 2] = rgb[2];
          }
        }
      }
    }
  }
}

function isInsideRoundedRect(
  x: number,
  y: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number
): boolean {
  if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
  const cx =
    x < rx + radius ? rx + radius : x >= rx + rw - radius ? rx + rw - 1 - radius : x;
  const cy =
    y < ry + radius ? ry + radius : y >= ry + rh - radius ? ry + rh - 1 - radius : y;
  if (cx === x || cy === y) return true;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

export interface QrCardOptions {
  title?: string;
  subtitle?: string;
}

/**
 * Renders an ISO/IEC 18004 QR Code into a Telegram-responsive 840x560 RGB PNG
 * payment card (centered high-contrast QR on a rounded white plate framed in
 * Payvora dark cobalt so mobile & desktop Telegram display it cleanly without
 * blowing the QR code up edge-to-edge).
 */
export async function generateQrPngBytes(
  text: string,
  options?: QrCardOptions
): Promise<Uint8Array | null> {
  try {
    const cleanText = String(text || "").trim();
    if (!cleanText) return null;

    const qr = createQrMatrix(cleanText);
    if (!qr) return null;

    // Landscape 3:2 card proportions look balanced & compact in Telegram bubbles
    const cardW = 840;
    const cardH = 560;
    const stride = 1 + cardW * 3;
    const raw = new Uint8Array(stride * cardH);

    // Centered white QR plate dimensions & integer module scaling
    const plateSize = 392;
    const plateX = Math.floor((cardW - plateSize) / 2); // 224
    const plateY = Math.floor((cardH - plateSize) / 2); // 84
    const plateRadius = 24;

    const quietZone = 4;
    const totalModules = qr.size + quietZone * 2;
    const modScale = Math.max(3, Math.min(11, Math.floor((plateSize - 24) / totalModules)));
    const qrPixelSize = totalModules * modScale;
    const qrStartX = plateX + Math.floor((plateSize - qrPixelSize) / 2);
    const qrStartY = plateY + Math.floor((plateSize - qrPixelSize) / 2);

    const frameX = 18;
    const frameY = 18;
    const frameW = cardW - 36;
    const frameH = cardH - 36;
    const frameRadius = 28;

    const centerX = cardW / 2;
    const centerY = cardH / 2;

    for (let y = 0; y < cardH; y++) {
      const rowStart = y * stride;
      raw[rowStart] = 0x00; // PNG filter type 0 (None)
      const vy = y / cardH;

      for (let x = 0; x < cardW; x++) {
        const p = rowStart + 1 + x * 3;

        // 1. White rounded QR plate & crisp integer-scaled QR matrix
        if (isInsideRoundedRect(x, y, plateX, plateY, plateSize, plateSize, plateRadius)) {
          let isDarkModule = false;
          if (
            x >= qrStartX &&
            x < qrStartX + qrPixelSize &&
            y >= qrStartY &&
            y < qrStartY + qrPixelSize
          ) {
            const modX = Math.floor((x - qrStartX) / modScale) - quietZone;
            const modY = Math.floor((y - qrStartY) / modScale) - quietZone;
            if (modX >= 0 && modX < qr.size && modY >= 0 && modY < qr.size) {
              isDarkModule = qr.modules[modY * qr.size + modX] === 1;
            }
          }

          if (isDarkModule) {
            // High-contrast deep ink (#091224) for 100% scanner accuracy
            raw[p] = 9;
            raw[p + 1] = 18;
            raw[p + 2] = 36;
          } else {
            raw[p] = 255;
            raw[p + 1] = 255;
            raw[p + 2] = 255;
          }
          continue;
        }

        // 2. Soft sky-blue outer border around the white plate (2px halo)
        const inPlateHalo = isInsideRoundedRect(
          x,
          y,
          plateX - 2,
          plateY - 2,
          plateSize + 4,
          plateSize + 4,
          plateRadius + 2
        );
        if (inPlateHalo) {
          raw[p] = 56;
          raw[p + 1] = 189;
          raw[p + 2] = 248;
          continue;
        }

        // 3. Outer Payvora dark cobalt gradient backdrop + subtle card border
        const dx = (x - centerX) / 360;
        const dy = (y - centerY) / 260;
        const glow = Math.max(0, 1 - (dx * dx + dy * dy));

        let r = Math.round(4 + vy * 5 + glow * 16);
        let g = Math.round(10 + vy * 12 + glow * 34);
        let b = Math.round(28 + vy * 24 + glow * 72);

        const inOuterFrame = isInsideRoundedRect(x, y, frameX, frameY, frameW, frameH, frameRadius);
        const inInnerFrame = isInsideRoundedRect(
          x,
          y,
          frameX + 2,
          frameY + 2,
          frameW - 4,
          frameH - 4,
          frameRadius - 2
        );

        if (inOuterFrame && !inInnerFrame) {
          r = 30;
          g = 78;
          b = 148;
        }

        raw[p] = Math.min(255, r);
        raw[p + 1] = Math.min(255, g);
        raw[p + 2] = Math.min(255, b);
      }
    }

    // Top Payvora & Asset header label + Bottom amount / scan instruction label
    const headerLabel = (options?.title || "PAYVORA DEPOSIT").slice(0, 34);
    const footerLabel = (options?.subtitle || "SCAN QR TO PAY").slice(0, 38);

    drawCenteredText(raw, stride, cardW, cardH, headerLabel, 50, 3, [224, 242, 254]);
    drawCenteredText(raw, stride, cardW, cardH, footerLabel, 512, 2, [125, 211, 252]);

    const ihdr = new Uint8Array(13);
    const ihdrView = new DataView(ihdr.buffer);
    ihdrView.setUint32(0, cardW, false);
    ihdrView.setUint32(4, cardH, false);
    ihdr[8] = 8; // 8-bit depth
    ihdr[9] = 2; // Color type 2: Truecolor RGB
    ihdr[10] = 0; // Compression
    ihdr[11] = 0; // Filter
    ihdr[12] = 0; // Interlace

    const idatData = await compressZlib(raw);
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdrChunk = makePngChunk("IHDR", ihdr);
    const idatChunk = makePngChunk("IDAT", idatData);
    const iendChunk = makePngChunk("IEND", new Uint8Array(0));

    const png = new Uint8Array(
      sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length
    );
    let offset = 0;
    for (const part of [sig, ihdrChunk, idatChunk, iendChunk]) {
      png.set(part, offset);
      offset += part.length;
    }
    return png;
  } catch (err) {
    console.warn("[QR_PNG_GENERATION_WARN]", err);
    return null;
  }
}
