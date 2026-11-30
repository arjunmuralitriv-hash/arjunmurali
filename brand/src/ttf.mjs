// Minimal TrueType (glyf) outliner: turns a string into SVG path data.
// Enough for setting a name or a short line; no shaping, kerning from the
// legacy 'kern' table only (GPOS kerning is not read, so space by eye).
import fs from 'fs';

export function loadFont(file) {
  const b = fs.readFileSync(file);
  const u16 = o => b.readUInt16BE(o), i16 = o => b.readInt16BE(o), u32 = o => b.readUInt32BE(o);
  const T = {};
  for (let i = 0, n = u16(4); i < n; i++) { const r = 12 + 16 * i; T[b.toString('latin1', r, r + 4)] = u32(r + 8); }
  if (!T.glyf) throw new Error('No glyf table (CFF fonts are not supported): ' + file);
  const upm = u16(T.head + 18), locFmt = i16(T.head + 50), nH = u16(T.hhea + 34), numGlyphs = u16(T.maxp + 4);
  const loca = i => locFmt ? u32(T.loca + 4 * i) : u16(T.loca + 2 * i) * 2;
  const adv = g => u16(T.hmtx + 4 * Math.min(g, nH - 1));
  // cmap: prefer (3,10) format 12, else (3,1) format 4
  let sub4 = 0, sub12 = 0;
  for (let i = 0, n = u16(T.cmap + 2); i < n; i++) {
    const r = T.cmap + 4 + 8 * i, p = u16(r), e = u16(r + 2), o = T.cmap + u32(r + 4), fmt = u16(o);
    if (p === 3 && e === 10 && fmt === 12) sub12 = o; else if (p === 3 && e === 1 && fmt === 4) sub4 = o;
  }
  const gid = cp => {
    if (sub12) { for (let i = 0, n = u32(sub12 + 12); i < n; i++) { const r = sub12 + 16 + 12 * i, s = u32(r), e = u32(r + 4); if (cp >= s && cp <= e) return u32(r + 8) + cp - s; } return 0; }
    const seg = u16(sub4 + 6) / 2, ends = sub4 + 14, starts = ends + 2 * seg + 2, deltas = starts + 2 * seg, ro = deltas + 2 * seg;
    for (let i = 0; i < seg; i++) {
      if (cp > u16(ends + 2 * i)) continue;
      const s = u16(starts + 2 * i); if (cp < s) return 0;
      const d = i16(deltas + 2 * i), r = u16(ro + 2 * i);
      if (!r) return (cp + d) & 0xffff;
      const g = u16(ro + 2 * i + r + 2 * (cp - s)); return g ? (g + d) & 0xffff : 0;
    }
    return 0;
  };
  const kern = new Map();
  if (T.kern && u16(T.kern + 2) > 0) {
    const s = T.kern + 4, fmt = u16(s + 4) >> 8;
    if (fmt === 0) for (let i = 0, n = u16(s + 6); i < n; i++) { const r = s + 14 + 6 * i; kern.set(u16(r) * 65536 + u16(r + 2), i16(r + 4)); }
  }
  // glyph contours as arrays of {x,y,on}
  const contours = (g, m = [1, 0, 0, 1, 0, 0]) => {
    const o = T.glyf + loca(g), len = loca(g + 1) - loca(g);
    if (!len) return [];
    const nc = i16(o);
    if (nc >= 0) {
      const ends = []; for (let i = 0; i < nc; i++) ends.push(u16(o + 10 + 2 * i));
      const nPts = nc ? ends[nc - 1] + 1 : 0;
      let p = o + 10 + 2 * nc; p += 2 + u16(p);
      const flags = [];
      while (flags.length < nPts) { const fl = b[p++]; flags.push(fl); if (fl & 8) { let rep = b[p++]; while (rep--) flags.push(fl); } }
      const xs = [], ys = []; let v = 0;
      for (const fl of flags) { if (fl & 2) { const d = b[p++]; v += fl & 16 ? d : -d; } else if (!(fl & 16)) { v += i16(p); p += 2; } xs.push(v); }
      v = 0;
      for (const fl of flags) { if (fl & 4) { const d = b[p++]; v += fl & 32 ? d : -d; } else if (!(fl & 32)) { v += i16(p); p += 2; } ys.push(v); }
      const out = []; let st = 0;
      for (const e of ends) { const c = []; for (let i = st; i <= e; i++) c.push({ x: m[0] * xs[i] + m[2] * ys[i] + m[4], y: m[1] * xs[i] + m[3] * ys[i] + m[5], on: flags[i] & 1 }); out.push(c); st = e + 1; }
      return out;
    }
    let p = o + 10, out = [], more = true;
    while (more) {
      const fl = u16(p), cg = u16(p + 2); p += 4;
      let dx, dy;
      if (fl & 1) { dx = i16(p); dy = i16(p + 2); p += 4; } else { dx = b.readInt8(p); dy = b.readInt8(p + 1); p += 2; }
      let a = 1, bb = 0, c = 0, d = 1; const f2 = q => i16(q) / 16384;
      if (fl & 8) { a = d = f2(p); p += 2; } else if (fl & 0x40) { a = f2(p); d = f2(p + 2); p += 4; } else if (fl & 0x80) { a = f2(p); bb = f2(p + 2); c = f2(p + 4); d = f2(p + 6); p += 8; }
      const mm = [a * m[0] + bb * m[2], a * m[1] + bb * m[3], c * m[0] + d * m[2], c * m[1] + d * m[3], m[0] * dx + m[2] * dy + m[4], m[1] * dx + m[3] * dy + m[5]];
      out = out.concat(contours(cg, mm));
      more = !!(fl & 0x20);
    }
    return out;
  };
  const glyphBox = g => { const o = T.glyf + loca(g); return loca(g + 1) - loca(g) ? { xMin: i16(o + 2), yMin: i16(o + 4), xMax: i16(o + 6), yMax: i16(o + 8) } : null; };
  return { upm, numGlyphs, gid, adv, kern, contours, glyphBox };
}

const f = n => +n.toFixed(2);

// Path data for `text` at font size `size`, baseline at (x, y). Returns { d, width }.
export function textPath(font, text, size, x = 0, y = 0, { tracking = 0, adjust = {} } = {}) {
  const s = size / font.upm; let pen = 0, d = '', prev = -1;
  const chars = [...text];
  chars.forEach((ch, idx) => {
    const g = font.gid(ch.codePointAt(0));
    if (prev >= 0) pen += (font.kern.get(prev * 65536 + g) || 0) * s;
    pen += (adjust[idx] || 0) * size;
    for (const c of font.contours(g)) {
      if (c.length < 2) continue;
      const P = c.map(p => ({ x: x + pen + p.x * s, y: y - p.y * s, on: p.on }));
      let st = P.findIndex(p => p.on), pts;
      if (st < 0) { const m = { x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2, on: 1 }; pts = [m, ...P.slice(1), P[0]]; }
      else pts = [...P.slice(st), ...P.slice(0, st)];
      d += `M${f(pts[0].x)} ${f(pts[0].y)}`;
      for (let i = 1; i <= pts.length; i++) {
        const p = pts[i % pts.length];
        if (p.on) { d += `L${f(p.x)} ${f(p.y)}`; continue; }
        const n = pts[(i + 1) % pts.length];
        const e = n.on ? n : { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 };
        d += `Q${f(p.x)} ${f(p.y)} ${f(e.x)} ${f(e.y)}`; if (n.on) i++;
      }
      d += 'Z';
    }
    pen += font.adv(g) * s + (idx < chars.length - 1 ? tracking * size : 0);
    prev = g;
  });
  return { d, width: pen };
}
