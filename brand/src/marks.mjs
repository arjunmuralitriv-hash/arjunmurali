// Geometry for the "Stone to code" A: solid stone on the left, zeros and ones on the right.
// One mark, three optical sizes:
//   mark     — 100-unit box, vector digits, for 64 px and up
//   mark32   — 32-pixel grid, pixel digits, for 32 to 63 px
//   mark16   — 16-pixel grid, a single 1 above a single 0, for 16 to 31 px
// Everything is exported as path data so the build can compose lockups and icons.

const f = n => +n.toFixed(2);
const poly = p => 'M' + p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z';

// Pixel bitmaps -> path data (one rectangle per horizontal run).
function bitmap(rows, x0, y0, px = 1) {
  let d = '';
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      if (row[i] !== '#') { i++; continue; }
      let k = i; while (row[k] === '#') k++;
      d += `M${f(x0 + i * px)} ${f(y0 + j * px)}h${f((k - i) * px)}v${f(px)}h${f(-(k - i) * px)}Z`;
      i = k;
    }
  });
  return d;
}

// ---- Primary mark (100-unit box) -------------------------------------------------
export const A = {
  apexL: 44.15, apexR: 55.85, top: 6.5, base: 92,
  footL: 13, footR: 87, leg: 16,           // horizontal leg width = clear-space unit X
  barTop: 60.5, barBot: 69.5,
};
const slope = (A.apexL - A.footL) / (A.base - A.top);
const xInL = y => A.footL + A.leg + (A.base - y) * slope;
const xOutR = y => A.footR - (A.base - y) * slope;
const xInR = y => A.footR - A.leg - (A.base - y) * slope;
export const yCounter = A.base - (100 - 2 * (A.footL + A.leg)) / 2 / slope;
export const SPLIT = 50;

export const stonePath = poly([
  [A.apexL, A.top], [SPLIT, A.top], [SPLIT, yCounter],
  [xInL(A.barTop), A.barTop], [SPLIT, A.barTop], [SPLIT, A.barBot],
  [xInL(A.barBot), A.barBot], [A.footL + A.leg, A.base], [A.footL, A.base],
]);

const rightPoly = [
  [SPLIT, A.top], [A.apexR, A.top], [A.footR, A.base], [A.footR - A.leg, A.base],
  [xInR(A.barBot), A.barBot], [SPLIT, A.barBot], [SPLIT, A.barTop], [xInR(A.barTop), A.barTop], [SPLIT, yCounter],
];
const inside = (x, y) => {
  let c = false;
  for (let i = 0, j = rightPoly.length - 1; i < rightPoly.length; j = i++) {
    const [xi, yi] = rightPoly[i], [xj, yj] = rightPoly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};

// Vector digits in the spirit of Geist Mono. Height h, width 0.68h, stroke 0.19h.
const GW = 0.68, GS = 0.19;
const rr = (x, y, w, h, r, rev) => rev
  ? `M${f(x + r)} ${f(y)}A${f(r)} ${f(r)} 0 0 0 ${f(x)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 0 ${f(x + r)} ${f(y + h)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 0 ${f(x + w)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 0 ${f(x + w - r)} ${f(y)}Z`
  : `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`;
export function glyph(d, x, y, h) {
  const w = GW * h, s = GS * h, r = 0.3 * h;
  if (d === '0') return rr(x, y, w, h, r) + rr(x + s, y + s, w - 2 * s, h - 2 * s, Math.max(r - s, 0.01), true);
  const P = [[0.25, 0], [0.45, 0], [0.45, 0.82], [0.64, 0.82], [0.64, 1], [0.05, 1], [0.05, 0.82], [0.25, 0.82], [0.25, 0.25], [0.04, 0.35], [0.04, 0.15]];
  return poly(P.map(([px, py]) => [x + px * h, y + py * h]));
}

// Eight rows on a terminal grid; the sixth row is the crossbar, set at the crossbar's height.
// Digits are fixed artwork: the sequence below is chosen, not generated, so it never spells
// or repeats a run longer than two.
const ROWS = 8, GH = 8.4, PITCH_X = 6.5, GAP = 1.3;
const SEQ = '1011001101001011010011010110';
export function digitField() {
  const H = (A.base - A.top) / ROWS, w = GW * GH;
  const x0 = SPLIT + GAP, cells = [];
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < 6; i++) {
    const gx = x0 + i * PITCH_X + (PITCH_X - w) / 2, gy = A.top + j * H + (H - GH) / 2;
    const corners = [[gx, gy], [gx + w, gy], [gx, gy + GH], [gx + w, gy + GH]].filter(([x, y]) => inside(x, y)).length;
    if (inside(gx + w / 2, gy + GH / 2) && corners >= 2) cells.push({ i, j, gx, gy });
  }
  let d = '', maxX = 0;
  cells.forEach((c, k) => { d += glyph(SEQ[k % SEQ.length], c.gx, c.gy, GH); maxX = Math.max(maxX, c.gx + w); });
  // No smaller drifting digits: next to full-size digits they read as sub- or superscripts.
  const sd = '';
  return { d, sd, n: cells.length, rows: [...Array(ROWS)].map((_, j) => cells.filter(c => c.j === j).length), maxX };
}

// ---- Optical size 32 (32-pixel grid) -----------------------------------------------
// Same idea with six pixel digits, 4 x 6 each, one-pixel strokes, on rows of seven pixels.
const D32 = {
  '0': ['.##.', '#..#', '#..#', '#..#', '#..#', '.##.'],
  '1': ['..#.', '.##.', '..#.', '..#.', '..#.', '.###'],
};
export const mark32 = (() => {
  const L = poly([[13, 2], [16, 2], [16, 9.36], [12.89, 17], [16, 17], [16, 21], [11.26, 21], [8, 29], [2, 29]]);
  const place = [[17, 2, '1'], [17, 9, '0'], [17, 16, '1'], [22, 16, '0'], [22, 23, '0'], [27, 23, '1']];
  const R = place.map(([x, y, c]) => bitmap(D32[c], x, y)).join('');
  return { L, R };
})();

// ---- Optical size 16 (16-pixel grid) -------------------------------------------------
// The honest minimum: the stone half, a one-pixel break, then a single 1 above a single 0.
export const mark16 = (() => {
  const L = poly([[6.5, 1], [8, 1], [8, 5.33], [6.16, 10], [8, 10], [8, 12], [5.38, 12], [4.2, 15], [1, 15]]);
  const one = ['.#.', '##.', '.#.', '.#.', '.#.', '###'];
  const zero = ['.##.', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.'];
  return { L, R: bitmap(one, 9, 1) + bitmap(zero, 11, 8) };
})();



