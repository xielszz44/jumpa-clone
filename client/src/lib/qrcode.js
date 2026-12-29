// Renderer QR Code mini (byte mode, ECC level M, versi 1–10) tanpa dependency.
// Dipakai untuk menampilkan QRIS dari BorderPay di layar pembayaran.

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, eccLen) {
  const gen = rsGenerator(eccLen);
  const res = new Array(data.length + eccLen).fill(0);
  data.forEach((d, i) => (res[i] = d));
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (!coef) continue;
    for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
  }
  return res.slice(data.length);
}

// versi: [total codewords, ec per block, [[jumlah blok, data per blok], ...]] (ECC M)
const VERSIONS = {
  1: { total: 26, ec: 10, blocks: [[1, 16]] },
  2: { total: 44, ec: 16, blocks: [[1, 28]] },
  3: { total: 70, ec: 26, blocks: [[1, 44]] },
  4: { total: 100, ec: 18, blocks: [[2, 32]] },
  5: { total: 134, ec: 24, blocks: [[2, 43]] },
  6: { total: 172, ec: 16, blocks: [[4, 27]] },
  7: { total: 196, ec: 18, blocks: [[4, 31]] },
  8: { total: 242, ec: 22, blocks: [[2, 38], [2, 39]] },
  9: { total: 292, ec: 22, blocks: [[3, 36], [2, 37]] },
  10: { total: 346, ec: 26, blocks: [[4, 43], [1, 44]] },
};

const ALIGN = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
  7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};

const ECC_M_BITS = 0; // level M
const FORMAT_M = 0;

function dataCapacity(version) {
  const v = VERSIONS[version];
  return v.blocks.reduce((s, [n, d]) => s + n * d, 0);
}

function chooseVersion(len) {
  for (let v = 1; v <= 10; v++) {
    const cap = dataCapacity(v);
    // 4 mode bits + 8 length bits (byte mode, versi 1-9)
    if (cap * 8 >= 12 + len * 8) return v;
  }
  return null;
}

function buildCodewords(bytes, version) {
  const v = VERSIONS[version];
  const cap = dataCapacity(version);
  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  let pad = 0;
  while (data.length < cap) data.push(pad++ % 2 === 0 ? 0xec : 0x11);

  const blocks = [];
  let off = 0;
  v.blocks.forEach(([n, d]) => {
    for (let i = 0; i < n; i++) {
      const chunk = data.slice(off, off + d);
      off += d;
      blocks.push({ data: chunk, ec: rsEncode(chunk, v.ec) });
    }
  });
  const maxD = Math.max(...blocks.map((b) => b.data.length));
  const out = [];
  for (let i = 0; i < maxD; i++) blocks.forEach((b) => { if (i < b.data.length) out.push(b.data[i]); });
  for (let i = 0; i < v.ec; i++) blocks.forEach((b) => out.push(b.ec[i]));
  return out;
}

function buildMatrix(version, codewords) {
  const n = 17 + 4 * version;
  const m = Array.from({ length: n }, () => new Array(n).fill(0));
  const reserved = Array.from({ length: n }, () => new Array(n).fill(false));

  const finder = (r, c) => {
    for (let i = -1; i <= 7; i++) {
      for (let j = -1; j <= 7; j++) {
        const rr = r + i, cc = c + j;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const inBox = i >= 0 && i <= 6 && j >= 0 && j <= 6;
        const dark = inBox && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
        m[rr][cc] = dark ? 1 : 0;
        reserved[rr][cc] = true;
      }
    }
  };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);

  const centers = ALIGN[version];
  centers.forEach((r) => centers.forEach((c) => {
    if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) return;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const dark = Math.max(Math.abs(i), Math.abs(j)) !== 1;
        m[r + i][c + j] = dark ? 1 : 0;
        reserved[r + i][c + j] = true;
      }
    }
  }));

  for (let i = 8; i < n - 8; i++) {
    if (!reserved[6][i]) { m[6][i] = i % 2 === 0 ? 1 : 0; reserved[6][i] = true; }
    if (!reserved[i][6]) { m[i][6] = i % 2 === 0 ? 1 : 0; reserved[i][6] = true; }
  }

  // info format
  const fmt = (FORMAT_M << 3) | (ECC_M_BITS << 0);
  const fmtBits = ((fmt << 10) | bchRemainder(fmt << 10)) ^ 0x5412;
  const fbits = [];
  for (let i = 14; i >= 0; i--) fbits.push((fmtBits >> i) & 1);
  const setFmt = (r, c, bit) => { m[r][c] = bit; reserved[r][c] = true; };
  // sekitar finder kiri atas
  for (let i = 0; i < 6; i++) setFmt(8, i, fbits[14 - i]);
  setFmt(8, 7, fbits[8]);
  setFmt(8, 8, fbits[7]);
  setFmt(7, 8, fbits[6]);
  for (let i = 0; i < 6; i++) setFmt(5 - i, 8, fbits[5 - i]);
  // salinan (kanan bawah finder kanan atas & di atas finder kiri bawah)
  for (let i = 0; i < 8; i++) setFmt(8, n - 1 - i, fbits[14 - i]);
  for (let i = 0; i < 7; i++) setFmt(n - 7 + i, 8, fbits[6 - i]);
  setFmt(n - 8, 8, 1);

  // dark module
  m[n - 8][8] = 1; reserved[n - 8][8] = true;

  // data
  const bits = [];
  codewords.forEach((b) => { for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1); });
  let idx = 0;
  let up = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < n; k++) {
      const row = up ? n - 1 - k : k;
      for (let j = 0; j < 2; j++) {
        const c = col - j;
        if (reserved[row][c]) continue;
        const bit = idx < bits.length ? bits[idx++] : 0;
        m[row][c] = bit;
      }
    }
    up = !up;
  }

  // mask 0: (row + col) % 2 === 0
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!reserved[r][c] && (r + c) % 2 === 0) m[r][c] ^= 1;
    }
  }
  return m;
}

function bchRemainder(value) {
  let v = value;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if (v & (1 << i)) v ^= poly << (i - 10);
  }
  return v;
}

export function qrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  const version = chooseVersion(bytes.length);
  if (!version) return null;
  const cw = buildCodewords(Array.from(bytes), version);
  return { version, size: 17 + 4 * version, matrix: buildMatrix(version, cw) };
}
