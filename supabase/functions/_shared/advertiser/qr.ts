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

// ---------- Lossless PNG Encoder (Grayscale 8-bit) ----------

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

/**
 * Renders an ISO/IEC 18004 QR Code into a crisp grayscale PNG byte array.
 * Returns null cleanly if text is empty or exceeds QR Version 20 capacity.
 */
export async function generateQrPngBytes(text: string): Promise<Uint8Array | null> {
  try {
    const cleanText = String(text || "").trim();
    if (!cleanText) return null;

    const qr = createQrMatrix(cleanText);
    if (!qr) return null;

    const quietZone = 4;
    const totalModules = qr.size + quietZone * 2;
    const scale = Math.max(4, Math.min(12, Math.floor(380 / totalModules)));
    const imgSize = totalModules * scale;

    // Grayscale 8-bit raw scanlines (1 filter byte + imgSize pixels per row)
    const stride = 1 + imgSize;
    const raw = new Uint8Array(stride * imgSize);
    raw.fill(0xff);

    for (let y = 0; y < imgSize; y++) {
      const rowStart = y * stride;
      raw[rowStart] = 0x00; // Filter type 0 (None)
      const modY = Math.floor(y / scale) - quietZone;
      if (modY < 0 || modY >= qr.size) continue;

      for (let modX = 0; modX < qr.size; modX++) {
        if (qr.modules[modY * qr.size + modX] === 1) {
          const pxStart = rowStart + 1 + (modX + quietZone) * scale;
          raw.fill(0x00, pxStart, pxStart + scale);
        }
      }
    }

    const ihdr = new Uint8Array(13);
    const ihdrView = new DataView(ihdr.buffer);
    ihdrView.setUint32(0, imgSize, false);
    ihdrView.setUint32(4, imgSize, false);
    ihdr[8] = 8; // 8-bit depth
    ihdr[9] = 0; // Color type 0: Grayscale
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
