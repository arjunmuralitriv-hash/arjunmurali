// Storyboard v2: one scroll, seven scenes, keyed camera moves. Plain WebGL2, no libraries.
// Throwaway prototype: the real site rebuilds this in React Three Fiber.

const MODEL = new URLSearchParams(location.search).get('model') || 'terpsichore';
const cv = document.querySelector('canvas'), fail = document.getElementById('fail') || { style: {} };   // the HUD parts are optional: a page may leave them out
const gl = cv.getContext('webgl2', { antialias: true, alpha: true, depth: true, powerPreference: 'high-performance' });
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const stop = msg => { fail.textContent = msg; fail.style.display = 'block'; throw new Error(msg); };
if (!gl) stop('This browser could not start WebGL2, so the storyboard cannot run here.');

/* ======================= geometry ======================= */
class Geo { constructor() { this.p = []; this.n = []; this.i = []; }
  quad(a, b, c, d, n) { const o = this.p.length / 3; for (const v of [a, b, c, d]) { this.p.push(...v); this.n.push(...n); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  box(cx, cy, cz, sx, sy, sz) { const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]); this.quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0]);
    this.quad([x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [0, 0, 1]); this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]);
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]); this.quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0]); }
  arch(cx, cy, z, ri, ro, d, seg = 28, sweep = Math.PI) { for (let s = 0; s < seg; s++) { const a0 = sweep * s / seg, a1 = sweep * (s + 1) / seg, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const P = (r, c, sn, zz) => [cx + r * c, cy + r * sn, zz];
      this.quad(P(ri, c0, s0, z), P(ro, c0, s0, z), P(ro, c1, s1, z), P(ri, c1, s1, z), [0, 0, 1]);
      this.quad(P(ri, c1, s1, z), P(ri, c1, s1, z - d), P(ri, c0, s0, z - d), P(ri, c0, s0, z), [-(c0 + c1) / 2, -(s0 + s1) / 2, 0]);
      this.quad(P(ro, c0, s0, z), P(ro, c0, s0, z - d), P(ro, c1, s1, z - d), P(ro, c1, s1, z), [(c0 + c1) / 2, (s0 + s1) / 2, 0]); } }
  apse(cx, y0, y1, zf, r, seg = 20, k = 1) { const P = (a, y) => [cx + Math.cos(a) * r, y, zf - Math.sin(a) * r];
    for (let s = 0; s < seg; s++) { const a0 = Math.PI * s / seg, a1 = Math.PI * (s + 1) / seg, am = (a0 + a1) / 2;
      this.quad(P(a1, y0), P(a1, y1), P(a0, y1), P(a0, y0), [-Math.cos(am), 0, Math.sin(am)]);
      for (let t = 0; t < 8; t++) { const b0 = Math.PI / 2 * t / 8, b1 = Math.PI / 2 * (t + 1) / 8, bm = (b0 + b1) / 2;
        const S = (a, b) => [cx + Math.cos(a) * Math.cos(b) * r, y1 + Math.sin(b) * r * k, zf - Math.sin(a) * Math.cos(b) * r];
        this.quad(S(a1, b0), S(a1, b1), S(a0, b1), S(a0, b0), [-Math.cos(am) * Math.cos(bm), -Math.sin(bm), Math.sin(am) * Math.cos(bm)]); } } }
  q(a, b, c, d, n, flip) { flip ? this.quad(d, c, b, a, n) : this.quad(a, b, c, d, n); }
  // a pointed (equilateral) arch: two arcs, each struck from the opposite springing point. t0..t1 is the band of the moulding, xe the wall line the spandrel fills out to.
  pointed(cx, sy, z, hw, t0, t1, d, fill = 0, seg = 16) { for (const sd of [1, -1]) { const x0 = cx + sd * hw, ri = 2 * hw + t0, ro = 2 * hw + t1, ai = Math.acos(hw / ri), ao = Math.acos(hw / ro), xe = cx - sd * (hw + fill);
      const P = (r, a, zz) => [x0 - sd * r * Math.cos(a), sy + r * Math.sin(a), zz];
      for (let s = 0; s < seg; s++) { const u0 = s / seg, u1 = (s + 1) / seg, am = (u0 + u1) / 2 * ai;
        this.q(P(ri, u0 * ai, z), P(ro, u0 * ao, z), P(ro, u1 * ao, z), P(ri, u1 * ai, z), [0, 0, 1], sd > 0);
        this.q(P(ri, u1 * ai, z), P(ri, u1 * ai, z - d), P(ri, u0 * ai, z - d), P(ri, u0 * ai, z), [sd * Math.cos(am), -Math.sin(am), 0], sd > 0);
        if (fill) { const A = P(ro, u0 * ao, z - 0.03), D = P(ro, u1 * ao, z - 0.03); this.q(A, [xe, A[1], z - 0.03], [xe, D[1], z - 0.03], D, [0, 0, 1], sd > 0); } } } }
  // a four-sided outline (counter-clockwise, seen from the front) pushed back from z0 to z1
  prism(pts, z0, z1) { this.quad(...pts.map(p => [p[0], p[1], z0]), [0, 0, 1]);
    for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      this.quad([a[0], a[1], z0], [a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [dy / l, -dx / l, 0]); } }
  beam(x0, y0, x1, y1, th, z0, z1) { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l * th / 2, ny = dx / l * th / 2;
    this.prism([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], z0, z1); }
  spire(cx, y0, cz, s, hgt) { const c = [[cx - s, y0, cz + s], [cx + s, y0, cz + s], [cx + s, y0, cz - s], [cx - s, y0, cz - s]], top = [cx, y0 + hgt, cz], l = Math.hypot(hgt, s);
    [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]].forEach((hd, i) => this.quad(c[i], c[(i + 1) % 4], top, top, [hd[0] * hgt / l, s / l, hd[2] * hgt / l])); }
  done() { return { pos: new Float32Array(this.p), nrm: new Float32Array(this.n), idx: new Uint32Array(this.i) }; } }

function vnoise(x, y, z) { const h = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  return lerp(lerp(lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u), lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v), lerp(lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w); }

function buildBlock(min, max) { const g = new Geo(), G = 26, pad = 0.14, lo = [min[0] - pad, min[1], min[2] - pad], hi = [max[0] + pad, max[1] + 0.12, max[2] + pad];
  for (const [ax, ua, va, sd] of [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]]) { const o = g.p.length / 3;
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const q = [0, 0, 0]; q[ua] = lerp(lo[ua], hi[ua], i / G); q[va] = lerp(lo[va], hi[va], j / G); q[ax] = sd > 0 ? hi[ax] : lo[ax];
      const amp = 0.08 * smooth(0, 0.12, Math.min(i, G - i, j, G - j) / G);
      q[ax] += sd * amp * (vnoise(q[0] * 2.3, q[1] * 2.3, q[2] * 2.3) + 0.5 * vnoise(q[0] * 7, q[1] * 7, q[2] * 7) - 0.6); g.p.push(...q); g.n.push(0, 0, 0); }
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = o + j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1; g.i.push(a, b, c, b, d, c); } }
  const mid = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2);
  for (let t = 0; t < g.i.length; t += 3) { const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3], p = g.p;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * (p[a] - mid[0]) + ny * (p[a + 1] - mid[1]) + nz * (p[a + 2] - mid[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const k of [a, b, c]) { g.n[k] += nx; g.n[k + 1] += ny; g.n[k + 2] += nz; } }
  for (let k = 0; k < g.n.length; k += 3) { const l = Math.hypot(g.n[k], g.n[k + 1], g.n[k + 2]) || 1; g.n[k] /= l; g.n[k + 1] /= l; g.n[k + 2] /= l; }
  return g.done(); }

const BAY = 2.7;
// The closing building: the front of a gothic hall. Three niches under pointed arches, buttresses carrying pinnacles, a gable over each bay.
function buildFacade(floor) { const g = new Geo(), R = 0.98, spring = floor + 2.45, T1 = 0.14, T2 = 0.3, zf = 0.55, W = BAY * 3 + 1.0;
  const apex = spring + Math.sqrt((2 * R + T2) ** 2 - R * R), wallTop = apex + 0.5;
  for (const bx of [-BAY, 0, BAY]) { const mid = bx === 0, peak = wallTop + (mid ? 2.1 : 1.35);
    g.apse(bx, floor, spring, zf - 0.25, R, 20, 1.8);                                                    // the niche, with a pointed vault
    g.box(bx, floor - 0.16, zf + 0.12, 2.3, 0.32, 1.3); g.box(bx, floor - 0.42, zf + 0.02, 2.05, 0.2, 1.05);   // the plinth the figure stands on
    g.pointed(bx, spring, zf, R, 0, T1, 0.3); g.pointed(bx, spring, zf + 0.09, R, T1, T2, 0.12, T2);            // two orders of moulding
    for (const sd of [-1, 1]) { g.box(bx + sd * (R + T2 / 2), (floor + spring) / 2, zf - 0.1, T2, spring - floor, 0.32);   // jambs
      g.box(bx + sd * (R + 0.07), (floor + spring) / 2, zf + 0.1, 0.09, spring - floor, 0.09);                  // a slim shaft on each jamb
      g.box(bx + sd * (R + 0.07), spring + 0.05, zf + 0.1, 0.17, 0.1, 0.17);                                    // its capital
      g.beam(bx + sd * (BAY / 2 - 0.2), spring + 0.9, bx, peak, 0.13, zf + 0.2, zf + 0.02); }                   // the gable
    g.prism([[bx - 0.62, wallTop + 0.06], [bx + 0.62, wallTop + 0.06], [bx, peak - 0.1], [bx, peak - 0.1]], zf + 0.06, zf - 0.1);
    g.arch(bx, apex + 0.52, zf + 0.1, 0.17, 0.25, 0.1, 24, Math.PI * 2);                                       // an oculus in the gable
    g.spire(bx, peak - 0.04, zf + 0.11, 0.07, 0.42); }
  g.box(0, (apex + wallTop) / 2 - 0.02, zf - 0.11, W, wallTop - apex + 0.2, 0.2);                              // wall above the arches
  for (const px of [-BAY * 1.5, -BAY / 2, BAY / 2, BAY * 1.5]) {                                               // buttresses, stepping back as they rise
    g.box(px, (floor + spring) / 2 - 0.2, zf + 0.16, 0.56, spring - floor + 0.4, 0.62); g.box(px, spring + 0.06, zf + 0.2, 0.64, 0.1, 0.7);
    g.box(px, (spring + wallTop) / 2 + 0.1, zf + 0.08, 0.44, wallTop - spring, 0.46); g.box(px, wallTop + 0.16, zf + 0.1, 0.52, 0.1, 0.54);
    g.box(px, wallTop + 0.6, zf + 0.08, 0.28, 0.8, 0.28); g.box(px, wallTop + 1.02, zf + 0.08, 0.36, 0.07, 0.36); g.spire(px, wallTop + 1.05, zf + 0.08, 0.15, 1.15);
    for (const sx of [-0.1, 0.1]) g.box(px + sx, (floor + spring) / 2, zf + 0.49, 0.06, spring - floor, 0.06);  // clustered shafts on the face
    g.box(px, (floor + wallTop) / 2, zf - 0.3, BAY - 2 * R + (Math.abs(px) > BAY ? 1.0 : 0), wallTop - floor + 0.4, 0.1); }
  g.box(0, wallTop + 0.05, zf + 0.02, W + 0.1, 0.12, 0.42);                                                    // string course
  g.box(0, floor - 0.66, zf + 0.2, W + 0.4, 0.3, 1.5); g.box(0, floor - 0.92, zf + 0.45, W + 0.9, 0.24, 2.0); g.box(0, floor - 1.14, zf + 0.7, W + 1.4, 0.22, 2.5);   // steps
  return g.done(); }

function buildColumn() { const g = new Geo(), SEG = 96, rings = []; const add = (y0, y1, n, rf) => { for (let i = 0; i <= n; i++) rings.push([lerp(y0, y1, i / n), rf(i / n)]); };
  add(-1.27, -1.1, 6, u => 0.5 + 0.08 * Math.sin(Math.PI * u)); add(-1.1, 1.05, 40, u => 0.42 - 0.06 * u); add(1.05, 1.27, 8, u => 0.36 + 0.2 * u);
  for (let r = 0; r < rings.length - 1; r++) for (let s = 0; s < SEG; s++) { const a0 = s / SEG * 6.2832, a1 = (s + 1) / SEG * 6.2832, [y0, r0] = rings[r], [y1, r1] = rings[r + 1], am = (a0 + a1) / 2;
    g.quad([Math.cos(a0) * r0, y0, Math.sin(a0) * r0], [Math.cos(a0) * r1, y1, Math.sin(a0) * r1], [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], [Math.cos(a1) * r0, y0, Math.sin(a1) * r0], [Math.cos(am), 0, Math.sin(am)]); }
  g.box(0, -1.335, 0, 1.26, 0.13, 1.26); g.box(0, 1.335, 0, 1.2, 0.13, 1.2); return g.done(); }

// The measure, done the way software does it: the mesh is cut into level cross-sections (every line is a real outline of the model
// at that height), boxed by its bounds with brackets at the corners, and given a ruled height scale and an axis marker.
// Each vertex carries its place in the drawing order, which a scan pulse then travels along.
const SLICES = 16;
function buildMeasure(mesh, min, max) { const v = [], { pos, idx } = mesh, H = max[1] - min[1];
  const seg = (a, b, t0, t1) => v.push(...a, t0, ...b, t1 ?? t0);
  for (let k = 0; k < SLICES; k++) { const y = min[1] + H * (k + 0.5) / SLICES, t = 0.12 + 0.66 * k / (SLICES - 1);
    for (let i = 0; i < idx.length; i += 3) { const p = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], d = p.map(o => pos[o + 1] - y), hit = [];
      for (let e = 0; e < 3; e++) { const i0 = e, i1 = (e + 1) % 3; if ((d[i0] > 0) !== (d[i1] > 0)) { const u = d[i0] / (d[i0] - d[i1]); hit.push([lerp(pos[p[i0]], pos[p[i1]], u), y, lerp(pos[p[i0] + 2], pos[p[i1] + 2], u)]); } }
      if (hit.length === 2) seg(hit[0], hit[1], t); } }
  const pad = 0.1, lo = [min[0] - pad, min[1], min[2] - pad], hi = [max[0] + pad, max[1] + pad, max[2] + pad], L = 0.2;
  for (const cx of [0, 1]) for (const cy of [0, 1]) for (const cz of [0, 1]) { const c = [cx ? hi[0] : lo[0], cy ? hi[1] : lo[1], cz ? hi[2] : lo[2]];   // corner brackets
    for (let ax = 0; ax < 3; ax++) { const e = c.slice(); e[ax] += (([cx, cy, cz][ax]) ? -1 : 1) * L; seg(c, e, 0.02, 0.08); } }
  for (const [x, z] of [[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]]) for (let j = 0; j < 14; j++) { const y0 = lerp(lo[1] + L, hi[1] - L, j / 14), y1 = lerp(lo[1] + L, hi[1] - L, (j + 0.45) / 14); seg([x, y0, z], [x, y1, z], 0.1 + 0.6 * j / 14); }   // dashed uprights
  const rx = hi[0] + 0.16, rz = hi[2]; seg([rx, lo[1], rz], [rx, hi[1] - pad, rz], 0.05, 0.85);                                             // the height scale
  for (let j = 0; j <= 14; j++) { const y = lerp(lo[1], hi[1] - pad, j / 14); seg([rx, y, rz], [rx + (j % 7 === 0 ? 0.12 : 0.06), y, rz], 0.08 + 0.75 * j / 14); }
  const o = [lo[0], lo[1] + 0.004, hi[2]]; seg(o, [o[0] + 0.45, o[1], o[2]], 0.0, 0.06); seg(o, [o[0], o[1] + 0.45, o[2]], 0.0, 0.06); seg(o, [o[0], o[1], o[2] - 0.45], 0.0, 0.06);   // axis marker
  return new Float32Array(v); }

function scatter(mesh, n) { const { pos, nrm, idx } = mesh, T = idx.length / 3, cum = new Float64Array(T); let total = 0;
  for (let t = 0; t < T; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; cum[t] = total; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = Math.random() * total; let lo = 0, hi = T - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    const a = idx[lo * 3] * 3, b = idx[lo * 3 + 1] * 3, c = idx[lo * 3 + 2] * 3; let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = pos[a + k] * w + pos[b + k] * u + pos[c + k] * v; N[i * 3 + k] = nrm[a + k] * w + nrm[b + k] * u + nrm[c + k] * v; } }
  return { P, N }; }

/* ======================= the figure: a baked low-poly model, or a stand-in ======================= */
const mdl = document.getElementById('mdl') || {};
async function loadFigure(name = MODEL, label = true) {
  try { const base = `./assets/${name}/`, meta = await (await fetch(base + 'mesh.json')).json();
    const bin = async f => (await fetch(base + f)).arrayBuffer();
    const [p, n, u, i] = await Promise.all([bin('pos.bin'), bin('nrm.bin'), bin('uv.bin'), bin('idx.bin')]);
    const idx = meta.indexType === 'uint32' ? new Uint32Array(i) : new Uint32Array(new Uint16Array(i));
    if (label) mdl.textContent = `${(idx.length / 3).toLocaleString('en')} triangles`;
    return { pos: new Float32Array(p), nrm: new Float32Array(n), uv: new Float32Array(u), idx, base, meta };
  } catch (e) { if (!label) return null; mdl.textContent = 'stand-in column (model not found)'; return buildColumn(); } }
const figure = await loadFigure();
const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
for (let i = 0; i < figure.pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], figure.pos[i + k]); max[k] = Math.max(max[k], figure.pos[i + k]); }
const block = buildBlock(min, max), facade = buildFacade(min[1]), measure = buildMeasure(figure, min, max);
// every edge of the figure's mesh once, for the wireframe
function edgesOf(idx) { const seen = new Set(), out = [];
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + (k + 1) % 3], key = a < b ? a * 1048576 + b : b * 1048576 + a; if (!seen.has(key)) { seen.add(key); out.push(a, b); } }
  return new Uint32Array(out); }
const wires = edgesOf(figure.idx);
// the piece that has not been made yet: a second figure, only ever shown as dust
const OTHER = MODEL === 'giuliano' ? 'terpsichore' : 'giuliano'; let figure2 = null;

/* ======================= shaders ======================= */
const COMMON = `
uniform float uSolid, uInv, uYmin, uYmax;
float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
float reveal(vec3 p){ float h = clamp((p.y - uYmin) / (uYmax - uYmin), 0.0, 1.0); h = mix(h, 1.0 - h, uInv);
  return uSolid*1.5 - 0.25 - (h*0.72 + noise(p*4.0)*0.28); }`;

const DUST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aDrift; layout(location=1) in vec4 aR; layout(location=2) in vec3 aT; layout(location=3) in vec3 aN;
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff, uPtr, uCentre; uniform vec2 uHalf; uniform float uT, uForm, uD, uPx, uFade;
out float vA; out float vAcc;
${COMMON}
float ease(float t){ return t*t*(3.0-2.0*t); }
void main(){
  vec3 d = aDrift + uCentre;
  d.x = uCentre.x + mod(aDrift.x + uT*0.04*(0.4+aR.x) + uHalf.x, 2.0*uHalf.x) - uHalf.x;
  d.y += sin(uT*(0.18+aR.y*0.3) + aR.z*6.283)*0.12; d.z += cos(uT*(0.15+aR.x*0.25) + aR.w*6.283)*0.16;
  float bound = step(aR.w, 0.86);
  float f = bound * ease(clamp(uForm*1.7 - aR.y*0.7, 0.0, 1.0));
  float v = reveal(aT), made = smoothstep(-0.03, 0.05, v);
  float hover = (0.012 + 0.03*aR.z + 0.012*sin(uT*1.7 + aR.x*6.283)) * (1.0 - made);
  vec3 p = mix(d, uOff + uRot*(aT + aN*hover), f);
  float arc = sin(f*3.14159);
  p += arc * (vec3(aR.y-0.5, aR.z-0.5, aR.w-0.3)*vec3(1.8,1.3,2.8) + 0.3*vec3(sin(p.y*2.1+uT*0.7+aR.x*6.0), cos(p.x*1.7+uT*0.6), sin(p.x*1.3+p.y*1.1+uT*0.5)));
  vec2 dv = p.xy - uPtr.xy; float push = smoothstep(0.5, 0.0, length(dv)) * uPtr.z * (1.0 - made*f);
  p.xy += normalize(dv + 1e-5)*push*0.2; p.z += push*0.4;
  gl_Position = uVP * vec4(p, 1.0);
  float dist = gl_Position.w, blur = abs(dist - uD), gone = made*f;
  float size = uPx * mix(1.1 + aR.w*1.8, 1.3, f) * (1.0 + blur*0.9) * (uD / max(dist, 0.25)) * (1.0 - gone);
  gl_PointSize = min(size, uPx*46.0);
  vec2 ndc = gl_Position.xy / dist; float beam = exp(-pow((ndc.x + ndc.y*0.53 - 0.38)/0.36, 2.0));
  float flare = f * smoothstep(-0.10, -0.01, v) * (1.0 - made);
  vA = (mix(0.09 + 0.5*beam, 0.5, f) + flare*0.9) / (1.0 + blur*blur*1.1) * (1.0 - gone) * smoothstep(0.2, 0.7, dist) * mix(1.0, uFade, bound);
  vAcc = max(step(0.9, aR.w)*(1.0 - f), flare);
}`;
const DUST_FS = `#version 300 es
precision mediump float; in float vA; in float vAcc; out vec4 o;
void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.12, d) * vA;
  o = vec4(mix(vec3(0.80,0.88,1.0), vec3(1.0,0.77,0.42), vAcc)*a, a); }`;

const STONE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV;
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff;
out vec3 vLocal; out vec3 vN; out vec3 vW; out vec2 vUV;
void main(){ vLocal = aP; vN = uRot*aN; vW = uOff + uRot*aP; vUV = aUV; gl_Position = uVP * vec4(vW, 1.0); }`;
const STONE_FS = `#version 300 es
precision highp float;
in vec3 vLocal; in vec3 vN; in vec3 vW; in vec2 vUV;
uniform vec3 uEye, uTint, uKey; uniform float uFog; uniform float uCut, uAlpha, uRough, uGlow, uHasMap, uHasAlbedo, uRim, uMason, uDetail; uniform mat3 uRot; uniform sampler2D uNormalMap, uAOMap, uAlbedoMap; out vec4 o;
${COMMON}
// tangent frame from screen-space derivatives, so the mesh needs no stored tangents
mat3 frame(vec3 N, vec3 p, vec2 uv){ vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1); vec3 T = dp2p*du1.x + dp1p*du2.x, B = dp2p*du1.y + dp1p*du2.y;
  float inv = inversesqrt(max(max(dot(T,T), dot(B,B)), 1e-12)); return mat3(T*inv, B*inv, N); }
void main(){
  float v = reveal(vLocal); float edge = mix(v, -v, uCut); if (edge < 0.0) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float ao = 1.0;
  if (uHasMap > 0.5) { vec3 m = texture(uNormalMap, vUV).xyz*2.0 - 1.0; m.xy *= 1.35; n = normalize(frame(n, vW, vUV) * normalize(m)); ao = mix(1.0, texture(uAOMap, vUV).r, 0.9); ao *= ao; }
  vec3 V = normalize(uEye - vW);
  float vein = noise(vLocal*2.2 + noise(vLocal*1.3)*2.5);
  vec3 base = mix(vec3(0.80,0.83,0.90), vec3(0.93,0.95,1.0), noise(vLocal*7.0));
  base = mix(base, vec3(0.42,0.47,0.58), smoothstep(0.035, 0.0, abs(vein - 0.5))*0.5*(1.0 - 0.7*uRough));
  // the scan's own surface colour, cooled slightly toward the scene's light
  if (uHasAlbedo > 0.5) { vec3 a = pow(texture(uAlbedoMap, vUV).rgb, vec3(2.2)); base = mix(a, vec3(dot(a, vec3(0.3,0.6,0.1))), 0.35) * vec3(1.02,1.08,1.2) * 1.25; }
  float sparkle = 1.0;
  if (uDetail > 0.5) { // Carrara marble: the weathered scan is lifted toward clean white stone, then veined
    float lum = dot(base, vec3(0.3, 0.6, 0.1));
    base = mix(base, vec3(0.90, 0.92, 0.97)*(0.5 + 0.62*lum), 0.6);
    float g = 0.5*noise(vLocal*95.0) + 0.3*noise(vLocal*230.0) + 0.2*noise(vLocal*540.0);
    base *= 0.88 + 0.24*g;                                                             // crystalline grain
    vec3 wp = vLocal + 0.38*vec3(noise(vLocal*1.9), noise(vLocal*1.9 + 7.0), noise(vLocal*1.9 + 13.0));   // veins wander: the pattern is warped before it is read
    base *= 0.86 + 0.26*noise(wp*1.3);                                                 // soft clouding through the block
    float v1 = abs(noise(wp*2.6) - 0.5), v2 = abs(noise(wp*6.1 + 3.0) - 0.5), v3 = abs(noise(wp*14.0 + 9.0) - 0.5);
    float vein = smoothstep(0.034, 0.0, v1)*0.8 + smoothstep(0.02, 0.0, v2)*0.5 + smoothstep(0.012, 0.0, v3)*0.28;
    vein *= smoothstep(0.35, 0.6, noise(vLocal*1.1 + 30.0)) * (1.0 - 0.6*smoothstep(0.85, 1.0, vLocal.y));   // veins come and go rather than closing into rings, and stay light on the face
    base = mix(base, vec3(0.27, 0.33, 0.48), clamp(vein, 0.0, 1.0)*0.62);              // grey-blue veins at three scales
    vec3 gp = vLocal*260.0; float e = 0.4, h0 = noise(gp);
    n = normalize(n - uRot*vec3(noise(gp + vec3(e,0,0)) - h0, noise(gp + vec3(0,e,0)) - h0, noise(gp + vec3(0,0,e)) - h0)*0.2);
    sparkle = 0.5 + 1.1*noise(vLocal*420.0); }
  // rough faces read as cut stone: a fine, low-contrast grain rather than coarse blotches
  base *= mix(1.0, 0.9 + 0.2*(0.6*noise(vLocal*64.0) + 0.4*noise(vLocal*150.0)), uRough) * uTint;
  if (uMason > 0.5) { // coursed masonry: a joint every course, and upright joints staggered from course to course
    float row = floor(vLocal.y/0.46), jy = abs(fract(vLocal.y/0.46) - 0.5), jx = abs(fract((vLocal.x + vLocal.z)/0.92 + row*0.5) - 0.5);
    float joint = max(smoothstep(0.47, 0.495, jy), smoothstep(0.485, 0.498, jx));
    base *= (0.86 + 0.28*hash(vec3(row, floor((vLocal.x + vLocal.z)/0.92 + row*0.5), 1.0))) * (1.0 - 0.45*joint); }
  vec3 L1 = normalize(uKey), L2 = normalize(vec3(-0.85, 0.1, -0.2));
  float d1 = max((dot(n, L1) + 0.2)/1.2, 0.0), d2 = max((dot(n, L2) + 0.4)/1.4, 0.0);
  vec3 H = normalize(L1 + V);
  vec3 col = base * (vec3(0.86,0.93,1.0)*d1*1.15 + vec3(0.05,0.14,0.46)*d2*0.34 + vec3(0.010,0.016,0.04)) * ao;
  col += vec3(0.85,0.93,1.0) * pow(max(dot(n, H), 0.0), 56.0) * 0.3 * sparkle * d1 * (1.0 - uRough) * ao;
  if (uDetail > 0.5) { // marble lets light in: a broad polished sheen, and a glow where light passes through thin edges
    col += vec3(0.80,0.90,1.0) * pow(max(dot(n, H), 0.0), 12.0) * 0.10 * d1 * ao;
    col += base * vec3(0.45,0.68,1.0) * pow(clamp(dot(V, -L1), 0.0, 1.0), 2.5) * pow(1.0 - abs(dot(n, V)), 1.5) * 0.9; }
  col += vec3(0.16,0.42,1.0) * pow(1.0 - max(dot(n, V), 0.0), 2.6) * uRim;
  col += vec3(1.0,0.77,0.42) * smoothstep(0.032, 0.0, edge) * 1.25 * uGlow * step(0.002, uSolid) * step(uSolid, 0.998);
  col = mix(col, vec3(0.02,0.05,0.16), smoothstep(9.0 * uFog, 30.0 * uFog, distance(uEye, vW)));
  o = vec4(col*uAlpha, uAlpha);
}`;

// lines (the measure), chips (the carving), light shafts and the floor share one small "effects" program each
const LINE_VS = `#version 300 es
precision highp float; layout(location=0) in vec4 aPT; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff; uniform float uDraw, uScan, uPulse; out float vA;
void main(){ gl_Position = uVP * vec4(uOff + uRot*aPT.xyz, 1.0); vA = smoothstep(0.0, 0.06, uDraw*1.25 - aPT.w) * smoothstep(0.0, 0.15, uDraw);
  float dq = (aPT.w - uScan)/0.07; vA *= mix(1.0, 0.62 + 1.5*exp(-dq*dq), uPulse); }`;
const LINE_FS = `#version 300 es
precision mediump float; in float vA; uniform vec3 uCol; out vec4 o; void main(){ o = vec4(uCol*vA*0.85, vA*0.85); }`;

const CHIP_VS = `#version 300 es
precision highp float; layout(location=0) in vec4 aC; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff, uSize; uniform float uCarve, uT, uPx, uYmin, uYmax; out float vA;
void main(){ float age = (uCarve*1.12 - aC.x) * 7.0; float ang = aC.y*6.2832; vec3 dir = vec3(cos(ang), 0.0, sin(ang));
  vec3 p0 = vec3(dir.x*uSize.x, mix(uYmax, uYmin, aC.x), dir.z*uSize.z);
  vec3 p = p0 + (dir*(0.7 + aC.z*1.3) + vec3(0.0, 0.5 + aC.w, 0.0))*age - vec3(0.0, 1.5, 0.0)*age*age;
  p += 0.04*vec3(sin(uT*3.0 + aC.y*40.0), 0.0, cos(uT*2.6 + aC.z*40.0))*age;
  gl_Position = uVP * vec4(uOff + uRot*p, 1.0);
  float live = step(0.0, age) * (1.0 - smoothstep(0.9, 1.5, age)) * step(0.001, uCarve) * step(uCarve, 0.999);
  gl_PointSize = uPx * (1.0 + aC.w*2.6) * (3.6 / max(gl_Position.w, 0.3)) * live; vA = live * (0.3 + aC.z*0.4); }`;
const CHIP_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o;
void main(){ vec2 q = abs(gl_PointCoord - 0.5); float a = step(q.x + q.y, 0.5) * vA; o = vec4(vec3(0.85,0.92,1.0)*a, a); }`;

const WIRE_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff; uniform float uBand, uWidth, uAmt, uBase; out float vA;
void main(){ gl_Position = uVP * vec4(uOff + uRot*(aP + aN*0.004), 1.0); float d = (aP.y - uBand)/uWidth; vA = (exp(-d*d) + uBase) * uAmt; }`;
const WIRE_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o; void main(){ o = vec4(vec3(0.32,0.60,1.0)*vA, 0.0); }`;

const FX_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aUV; uniform mat4 uVP; out vec2 vUV; out vec3 vW;
void main(){ vUV = aUV; vW = aP; gl_Position = uVP * vec4(aP, 1.0); }`;
const FX_FS = `#version 300 es
precision highp float; in vec2 vUV; in vec3 vW; uniform float uMode, uT, uAmt; uniform vec3 uFig; out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  if (uMode < 0.5) { // a shaft of light: soft across, streaked along, fading toward the floor
    float across = smoothstep(0.0, 0.35, vUV.x) * smoothstep(1.0, 0.65, vUV.x);
    float streak = 0.55 + 0.45*n2(vec2(vUV.x*9.0, vUV.y*1.5 - uT*0.05));
    float a = across * streak * smoothstep(1.0, 0.1, vUV.y) * smoothstep(0.0, 0.12, vUV.y) * 0.14 * uAmt;
    o = vec4(vec3(0.30,0.55,1.0)*a, 0.0);
  } else {           // the floor: a pool of blue light, and the figure's shadow
    float r = length(vW.xz - uFig.xz);
    float pool = exp(-r*r/5.0) * 0.22 * uAmt, shadow = smoothstep(1.25, 0.15, r) * 0.6 * uAmt;
    // a survey grid drawn on the floor, one line per unit
    vec2 fw = fwidth(vW.xz); vec2 gq = smoothstep(fw*1.6, vec2(0.0), abs(fract(vW.xz - 0.5) - 0.5));
    float grid = max(gq.x, gq.y) * exp(-r*r/16.0) * 0.20 * uAmt;
    o = vec4((vec3(0.10,0.28,0.85)*pool + vec3(0.22,0.48,1.0)*grid)*(1.0 - shadow), shadow*0.75);
  }
}`;

function program(vs, fs) { const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) stop('Shader error: ' + gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) stop('Link error: ' + gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  return { p, u }; }
const dust = program(DUST_VS, DUST_FS), stone = program(STONE_VS, STONE_FS), line = program(LINE_VS, LINE_FS), chip = program(CHIP_VS, CHIP_FS), fx = program(FX_VS, FX_FS), wire = program(WIRE_VS, WIRE_FS);

/* ======================= buffers ======================= */
const buf = (target, data, loc, n) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW);
  if (loc !== undefined) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); } return b; };
const vaoOf = m => { const v = gl.createVertexArray(); gl.bindVertexArray(v); buf(gl.ARRAY_BUFFER, m.pos, 0, 3); buf(gl.ARRAY_BUFFER, m.nrm, 1, 3); if (m.uv) buf(gl.ARRAY_BUFFER, m.uv, 2, 2); buf(gl.ELEMENT_ARRAY_BUFFER, m.idx); return { vao: v, count: m.idx.length }; };
const figV = vaoOf(figure), blockV = vaoOf(block), facV = vaoOf(facade);
// the lyre's strings: the scan has none (stone strings were never carved), so they are drawn in light, from the yoke down to the bar
const STR = []; if (MODEL === 'terpsichore') for (let i = 0; i < 7; i++) { const u = i / 6; for (const dx of [0, 0.0022]) STR.push(lerp(0.297, 0.417, u) + dx, 0.806, 0.142, u * 0.5, lerp(0.318, 0.452, u) + dx, 0.258, 0.07, u * 0.5 + 0.3); }
const strV = gl.createVertexArray(); gl.bindVertexArray(strV); buf(gl.ARRAY_BUFFER, new Float32Array(STR), 0, 4);
const wireV = gl.createVertexArray(); gl.bindVertexArray(wireV); buf(gl.ARRAY_BUFFER, figure.pos, 0, 3); buf(gl.ARRAY_BUFFER, figure.nrm, 1, 3); buf(gl.ELEMENT_ARRAY_BUFFER, wires);
const lineV = gl.createVertexArray(); gl.bindVertexArray(lineV); buf(gl.ARRAY_BUFFER, measure, 0, 4);
const CHIPS = 2400, chipData = new Float32Array(CHIPS * 4).map(() => Math.random());
const chipV = gl.createVertexArray(); gl.bindVertexArray(chipV); buf(gl.ARRAY_BUFFER, chipData, 0, 4);
// three shafts of light slanting down from the upper right, and one floor plane
const fxP = [], fxU = [], fxI = []; const fxQuad = (a, b, c, d) => { const o = fxP.length / 3; fxP.push(...a, ...b, ...c, ...d); fxU.push(0, 0, 1, 0, 1, 1, 0, 1); fxI.push(o, o + 1, o + 2, o, o + 2, o + 3); };
for (const [x, z, wd] of [[1.6, -1.4, 2.6], [-0.4, 0.9, 1.9], [3.4, 0.4, 2.2]]) fxQuad([x + 5.2, 6.5, z], [x + 5.2 + wd, 6.5, z], [x - 3.2 + wd, -2.2, z], [x - 3.2, -2.2, z]);
const shaftCount = fxI.length; fxQuad([-9, min[1] - 0.005, -9], [9, min[1] - 0.005, -9], [9, min[1] - 0.005, 9], [-9, min[1] - 0.005, 9]);
const fxV = gl.createVertexArray(); gl.bindVertexArray(fxV); buf(gl.ARRAY_BUFFER, new Float32Array(fxP), 0, 3); buf(gl.ARRAY_BUFFER, new Float32Array(fxU), 1, 2); buf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(fxI));

// baked maps arrive after the first frame; the figure simply gains detail when they do
let maps = 0, albedo = 0; const texN = gl.createTexture(), texA = gl.createTexture(), texC = gl.createTexture();
function loadTex(tex, url) { return new Promise(res => { const im = new Image(); im.onload = () => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); res(true); }; im.onerror = () => res(false); im.src = url; }); }
if (figure.meta?.normalMap && new URLSearchParams(location.search).get('maps') !== '0') {
  // phones and small screens take the 2K set when one exists
  const m = (innerWidth < 820 && figure.meta.maps2k) ? { ...figure.meta, ...figure.meta.maps2k } : figure.meta;
  Promise.all([loadTex(texN, figure.base + m.normalMap), loadTex(texA, figure.base + (m.aoMap || m.normalMap))]).then(([a, b]) => { if (a && b) { maps = 1; mdl.textContent += ' + baked detail'; } });
  if (m.albedoMap) loadTex(texC, figure.base + m.albedoMap).then(ok => { if (ok) { albedo = 1; mdl.textContent += ' + surface'; } });
}

const FOV = 35 * Math.PI / 180;
let w, h, dpr, N, dustVAO, dust2VAO = null, halfW, driftB, rndB;
function build() { dpr = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); gl.viewport(0, 0, cv.width, cv.height);
  N = w < 820 ? 30000 : 100000; halfW = 9;
  const drift = new Float32Array(N * 3), rnd = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { drift[i * 3] = (Math.random() * 2 - 1) * halfW; drift[i * 3 + 1] = (Math.random() * 2 - 1) * 4.2; drift[i * 3 + 2] = -5 + Math.random() * 9; for (let k = 0; k < 4; k++) rnd[i * 4 + k] = Math.random(); }
  driftB = buf(gl.ARRAY_BUFFER, drift); rndB = buf(gl.ARRAY_BUFFER, rnd);
  dustVAO = dustFor(figure); dust2VAO = figure2 ? dustFor(figure2) : null; if (plateArt.length) plateVAO = plateArt.map(dustOn); }
// one cloud of dust per figure: the same grains, with different places to settle
function dustFor(mesh, given) { const s = given || scatter(mesh, N), v = gl.createVertexArray(); gl.bindVertexArray(v);
  for (const [b, loc, n] of [[driftB, 0, 3], [rndB, 1, 4]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); }
  buf(gl.ARRAY_BUFFER, s.P, 2, 3); buf(gl.ARRAY_BUFFER, s.N, 3, 3); return v; }
/* The gallery: each project's mark, formed in dust. A row may carry data-logo="./assets/logos/name.svg" (or .png);
   until a logo is supplied, the project's name is set in the display face and used in its place. */
const rows = [...document.querySelectorAll('.work__row')], plateArt = []; let plateVAO = [];
const PLATE = { w: 0.68, h: 0.43, y: 0.22 }, plate = { want: 0, shown: 0, k: 1, hover: false, last: 0 };
function dustOn(pts) { const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), m = pts.length / 2;
  for (let i = 0; i < N; i++) { const j = Math.floor(Math.random() * m) * 2; P[i * 3] = pts[j]; P[i * 3 + 1] = pts[j + 1]; P[i * 3 + 2] = (Math.random() - 0.5) * 0.012; Nn[i * 3 + 2] = 1; }
  return dustFor(null, { P, N: Nn }); }
function artFrom(draw) { const W = 640, H = 400, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); draw(x, W, H);
  const d = x.getImageData(0, 0, W, H).data, pts = []; let solid = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 250) solid++;
  // a logo saved on a flat background has no transparency to read: its mark is then whatever differs from the corner colour
  const flat = solid > W * H * 0.8, k = [d[0], d[1], d[2]], on = i => flat ? Math.abs(d[i] - k[0]) + Math.abs(d[i + 1] - k[1]) + Math.abs(d[i + 2] - k[2]) > 90 : d[i + 3] > 110;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) if (on((py * W + px) * 4)) pts.push((px + Math.random() - 0.5) / W, (py + Math.random() - 0.5) / H);
  const out = [], mark = pts.length / 2, frame = Math.max(600, Math.round(mark * 0.16));
  for (let i = 0; i < mark; i++) out.push((pts[i * 2] - 0.5) * PLATE.w * 0.8, (0.5 - pts[i * 2 + 1]) * PLATE.h * 0.8 + PLATE.y);
  for (let i = 0; i < frame; i++) { const u = Math.random(), side = i % 4, fx = side === 0 ? -0.5 : side === 1 ? 0.5 : u - 0.5, fy = side === 2 ? -0.5 : side === 3 ? 0.5 : u - 0.5; out.push(fx * PLATE.w, fy * PLATE.h + PLATE.y); }   // the plate's edge
  return new Float32Array(out); }
const nameArt = name => artFrom((x, W, H) => { const words = name.split(' '), lines = []; let cur = '';
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; let size = 150;
  for (; size > 40; size -= 6) { x.font = `500 ${size}px "Shippori Mincho", Georgia, serif`; lines.length = 0; cur = '';
    for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (cur && x.measureText(t).width > W * 0.94) { lines.push(cur); cur = wd; } else cur = t; } lines.push(cur);
    if (lines.length <= 3 && lines.every(l => x.measureText(l).width <= W * 0.94) && lines.length * size * 1.08 <= H * 0.92) break; }
  lines.forEach((l, i) => x.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * size * 1.08)); });
// data-crop="x,y,w,h" (fractions of the image) keeps only part of a logo file, e.g. the project's own mark out of a shared lock-up
const logoArt = (src, crop) => new Promise(res => { const im = new Image(); im.onerror = () => res(null); im.onload = () => res(artFrom((x, W, H) => {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, c = (crop || '0,0,1,1').split(',').map(Number), sx = c[0] * iw, sy = c[1] * ih, sw = c[2] * iw, sh = c[3] * ih, s = Math.min(W * 0.94 / sw, H * 0.92 / sh);
  if (crop) { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); }
  x.drawImage(im, sx, sy, sw, sh, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s); })); im.src = src; });
if (rows.length) (document.fonts?.ready || Promise.resolve()).then(async () => {
  for (const r of rows) { const name = r.querySelector('.work__title')?.textContent.trim() || '', art = r.dataset.logo ? await logoArt(r.dataset.logo, r.dataset.crop) : null; plateArt.push(art && art.length > 2400 ? art : nameArt(name)); }
  plateVAO = plateArt.map(dustOn);
  const pick = (i, by) => { plate.want = i; plate.hover = by; plate.last = performance.now(); };
  rows.forEach((r, i) => { r.addEventListener('pointerenter', () => pick(i, true)); r.addEventListener('pointerleave', () => { plate.hover = false; plate.last = performance.now(); }); r.addEventListener('focusin', () => pick(i, true)); r.addEventListener('focusout', () => { plate.hover = false; }); });
});
loadFigure(OTHER, false).then(m => { if (m) { figure2 = m; if (driftB) dust2VAO = dustFor(m); } });

function persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; }
function basis(e, c) { let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; const zl = Math.hypot(...z); z = z.map(v => v / zl); let x = [z[2], 0, -z[0]]; const xl = Math.hypot(...x) || 1; x = x.map(v => v / xl);
  return { x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z }; }
function view(e, b) { const { x, y, z } = b; return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]; }
function mul4(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; }, I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/* ======================= the camera: one key per scene =======================
   e: where the camera is, t: what it looks at (both relative to the figure), pan: slides the figure sideways in frame
   (+ puts it on the right, leaving the left for text), yaw: how the figure is turned, lift: an arc added while travelling to the next key. */
const KEYS = [
  { e: [0.5, 0.5, 3.7], t: [0, 0.42, 0], pan: 0.8, yaw: 0.35, lift: 0.5 },         // 1 the idea: the figure, in dust only
  { e: [-2.4, 0.35, 3.3], t: [0, 0.1, 0], pan: 0.95, yaw: -0.35, lift: 1.0 },     // 2 inside: the dust figure
  { e: [1.5, 2.7, 4.3], t: [0, -0.15, 0], pan: -1.15, yaw: 0.25, lift: 0.4 },     // 3 the measure, seen from above
  { e: [1.7, 1.15, 2.3], t: [0, 1.15, 0], pan: 0.7, yaw: -0.7, lift: 0.3 },       // 4 the carving: the camera rides down with the cut
  { e: [0.5, 0.98, 1.45], t: [0, 0.95, 0], pan: 0.32, yaw: 0.3, lift: 1.6 },      // 5 the finish: close on the carved detail
  { e: [0.9, 0.05, 2.5], t: [0, 0.25, 0], pan: 1.2, yaw: 2.75, lift: 2.4 },       // 6 the gallery: she turns away, a silhouette beside the work
  { e: [0, 1.5, 17.0], t: [0, 1.75, 0], pan: 2.2, yaw: 0, lift: 0 }               // 7 the building
];
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

const caps = [...document.querySelectorAll('.cap')], steps = [...document.querySelectorAll('.steps li')], scn = document.getElementById('scn') || {};
const S = { f: 0, px: 0, py: 0, tx: 0, ty: 0, on: 0, onT: 0 };
const STEP = () => innerHeight * 1.25;
/* Page mode: when the document has [data-scene] sections, the story follows them instead of the raw scroll distance.
   Each section gives one anchor (the centre of the section, or of a [data-anchor] child) carrying its scene number; a section marked
   data-hold gives two (where it starts and stops filling the viewport), so its scene holds however long the section is.
   The story position is whatever anchor sits at the viewport centre, interpolated linearly between neighbours. */
const sections = [...document.querySelectorAll('[data-scene]')];
function anchors() { const out = [], vh = innerHeight;
  for (const s of sections) { const r = (innerWidth <= 820 ? s : s.querySelector('[data-anchor]') || s).getBoundingClientRect(), n = +s.dataset.scene, top = r.top + scrollY, bot = r.bottom + scrollY;
    // on a phone every section after the hero opens with a clear stage: the scene arrives there and holds until the copy has passed
    if (innerWidth <= 820 && n > 0) { out.push([top + vh * 0.05, n]); if (bot - vh / 2 > top + vh * 0.05) out.push([bot - vh / 2, n]); }
    else if (s.hasAttribute('data-hold') && r.height > vh) out.push([top + vh / 2, n], [bot - vh / 2, n]); else out.push([(top + bot) / 2, n]); }
  return out; }
function storyAt() { if (!sections.length) return scrollY / STEP();
  const a = anchors(), c = scrollY + innerHeight / 2; if (c <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++) if (c <= a[i][0]) return lerp(a[i - 1][1], a[i][1], (c - a[i - 1][0]) / (a[i][0] - a[i - 1][0] || 1));
  return a[a.length - 1][1]; }
function scrollFor(f) { if (!sections.length) return f * STEP();
  const a = anchors(); let y = f <= a[0][1] ? a[0][0] : a[a.length - 1][0];
  for (let i = 1; i < a.length; i++) { const [y0, f0] = a[i - 1], [y1, f1] = a[i];
    if (f0 === f1 && f === f0) { y = (y0 + y1) / 2; break; }                       // inside a hold: its middle
    if (f > f0 && f <= f1) { y = lerp(y0, y1, (f - f0) / (f1 - f0)); if (f < f1) break; } }
  return Math.max(0, y - innerHeight / 2); }
addEventListener('pointermove', e => { S.tx = e.clientX / w * 2 - 1; S.ty = 1 - e.clientY / h * 2; S.onT = 1; });
document.documentElement.addEventListener('pointerleave', () => { S.onT = 0; });
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });
let playing = null;
const playBtn = document.getElementById('play'); if (playBtn) playBtn.onclick = () => { scrollTo(0, 0); S.f = 0; playing = { t0: performance.now() + 600, dur: 52000 }; };
addEventListener('wheel', () => { playing = null; }, { passive: true }); addEventListener('touchstart', () => { playing = null; }, { passive: true });
history.scrollRestoration = 'manual';
window.go = f => scrollTo(0, scrollFor(f));
window.jump = f => { const y = scrollFor(f); window.lenis ? window.lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo({ top: y, behavior: 'instant' }); S.f = f; };   // for testing: no easing, lands at once
// for testing: save the next rendered frame of the 3D scene (over the page background colour) to captures/<name>.png
let wantCapture = null; window.capture = (name, crop) => new Promise(res => { wantCapture = { name, res, crop }; });
function doCapture() { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d');
  const g = x.createRadialGradient(c.width * 0.68, c.height * 1.08, 0, c.width * 0.68, c.height * 1.08, c.width * 0.9); g.addColorStop(0, '#1746B8'); g.addColorStop(0.3, '#0B1F4D'); g.addColorStop(0.62, '#060A14'); g.addColorStop(1, '#03050A');
  x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, 0, 0);
  const { name, res, crop } = wantCapture; wantCapture = null;
  if (crop) { const [x0, y0, x1, y1] = crop.map((v, i) => Math.round(v * (i % 2 ? c.height : c.width))), d = document.createElement('canvas'); d.width = x1 - x0; d.height = y1 - y0;
    d.getContext('2d').drawImage(c, x0, y0, d.width, d.height, 0, 0, d.width, d.height); d.toBlob(b => fetch(`/captures/${name}.png`, { method: 'PUT', body: b }).then(r => res(r.status))); return; }
  c.toBlob(b => fetch(`/captures/${name}.png`, { method: 'PUT', body: b }).then(r => res(r.status))); }   // for testing: go(3.2) jumps to the middle of the carving

const TAGS = [];
if (sections.length) { const n = v => v.toLocaleString('en'), tris = figure.idx.length / 3, size = figure.meta?.mapSize || 4096, credit = { terpsichore: 'CMA 1968.212', giuliano: 'SMK cast' };
  const st = document.createElement('style'); st.textContent = `.tags{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden}
.tag{position:absolute;left:0;top:0;display:flex;align-items:center;gap:8px;font:400 10px/1.35 "Geist Mono",ui-monospace,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;opacity:0;will-change:transform,opacity;text-shadow:0 0 8px #03050A,0 0 2px #03050A}
.tag i{width:5px;height:5px;border:1px solid #5B92FF;border-radius:50%;flex:none}.tag u{width:42px;height:1px;background:rgba(91,146,255,.65);flex:none}
.tag span{display:block;color:#5B92FF}.tag b{display:block;font-weight:400;color:#E9EEF8}.tag--l{flex-direction:row-reverse;text-align:right}
@media (max-width:820px){.tags{display:none}}`; document.head.append(st);
  const box = document.createElement('div'); box.className = 'tags'; box.setAttribute('aria-hidden', 'true'); cv.after(box);
  // [point on the figure, first scene, last scene, label, value, side, fixed in the world rather than turning with the figure]
  const defs = [
    [[0.05, 1.22, 0.1], -1, 0.45, 'Point cloud', n(innerWidth < 820 ? 30000 : 100000) + ' points', 'r'],
    [[-0.32, 0.25, 0.25], -1, 0.45, 'Source scan', credit[MODEL] || MODEL, 'l'],
    [[0.1, 1.0, 0.2], 0.7, 1.5, 'Wireframe', n(figure.pos.length / 3) + ' vertices', 'l'],
    [[0.3, -0.2, 0.3], 0.7, 1.5, 'Stone', 'not cut yet', 'l'],
    [[0, 1.4, 0], 1.6, 2.4, 'Bounds', `${(max[0] - min[0]).toFixed(2)} × ${(max[1] - min[1]).toFixed(2)} × ${(max[2] - min[2]).toFixed(2)}`, 'l'],
    [[-0.3, 0.2, 0.3], 1.6, 2.4, 'Cross-sections', SLICES + ' level cuts', 'l'],
    [[0.45, -0.3, 0.3], 2.6, 3.5, 'Mesh', n(tris) + ' triangles', 'r'],
    [[0.02, 1.2, 0.22], 3.7, 4.4, 'Normal map', `${size} × ${size}`, 'r'],
    [[-0.25, 0.55, 0.28], 3.7, 4.4, 'Ambient occlusion', 'baked from ' + n(figure.meta?.sourceTriangles || 0) + ' tri', 'r'],
    [[BAY, 1.55, 0], 5.75, 7, 'Next piece', credit[OTHER] + ' · point cloud', 'r', 1]
  ].filter(d => !d[4].includes('from 0 tri'));
  for (const [p, f0, f1, k, v, side, world] of defs) { const el = document.createElement('div'); el.className = 'tag' + (side === 'l' ? ' tag--l' : ''); el.innerHTML = `<i></i><u></u><div><span>${k}</span><b>${v}</b></div>`; box.append(el); TAGS.push({ p, f0, f1, el, side, world }); } }
function placeTags(vp, rot, f) { for (const g of TAGS) { const o = smooth(g.f0, g.f0 + 0.18, S.f) * (1 - smooth(g.f1 - 0.18, g.f1, S.f)); if (o < 0.01) { if (g.el.style.opacity !== '0') g.el.style.opacity = '0'; continue; }
    const [x, y, z] = g.p, wx = g.world ? x : rot[0] * x + rot[6] * z, wz = g.world ? z - 0.1 : rot[2] * x + rot[8] * z;
    const cx = vp[0] * wx + vp[4] * y + vp[8] * wz + vp[12], cy = vp[1] * wx + vp[5] * y + vp[9] * wz + vp[13], cw = vp[3] * wx + vp[7] * y + vp[11] * wz + vp[15];
    if (cw < 0.1) { g.el.style.opacity = '0'; continue; }
    const sx = (cx / cw * 0.5 + 0.5) * w, sy = (0.5 - cy / cw * 0.5) * h;
    g.el.style.opacity = o.toFixed(3); g.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(${g.side === 'l' ? 'calc(-100% + 3px)' : '-3px'},-50%)`; } }

const t0 = performance.now(); let last = t0, frames = 0, fpsT = t0; const fpsEl = document.getElementById('fps') || {};
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = reduce ? 0 : (now - t0) / 1000;
  frames++; if (now - fpsT > 500) { fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)); frames = 0; fpsT = now; }
  if (playing) { const k = clamp((now - playing.t0) / playing.dur); scrollTo(0, k * STEP() * 6.05); if (k >= 1) playing = null; }
  const kd = reduce ? 1 : 1 - Math.exp(-dt * 3.6), kp = reduce ? 1 : 1 - Math.exp(-dt * 3);
  S.f += (storyAt() - S.f) * kd; S.px += (S.tx - S.px) * kp; S.py += (S.ty - S.py) * kp; S.on += (S.onT - S.on) * kp;
  const f = clamp(S.f, 0, 6), wide = w > 820;

  // --- what the story is doing at this point in the scroll ---
  const gather = reduce ? 1 : smooth(0.2, 3.2, (now - t0) / 1000), ghost = smooth(0.75, 1.3, f);   // the dust gathers into the figure as the page opens; the block only appears later, as a ghost around it
  const drawn = smooth(1.5, 2.05, f) * (1 - smooth(2.35, 2.62, f));
  const carve = smooth(2.5, 3.55, f);
  const sil = smooth(4.5, 5.0, f) * (1 - smooth(5.3, 5.7, f));
  const built = smooth(5.35, 6.0, f), next = smooth(5.62, 6.05, f);
  // the gallery: the figure steps out and the dust forms the mark of whichever project is picked
  // the figure leaves first and the mark forms after it, so the two are never on screen together (and the reverse on the way out)
  const away = wide && plateVAO.length ? smooth(4.5, 4.72, f) * (1 - smooth(5.16, 5.3, f)) : 0;
  const gal = wide && plateVAO.length ? smooth(4.7, 4.95, f) * (1 - smooth(5.08, 5.18, f)) : 0;
  if (gal > 0.01) { if (!plate.hover && !reduce && now - plate.last > 3400) { plate.want = (plate.want + 1) % plateVAO.length; plate.last = now; }
    if (plate.want !== plate.shown) { plate.k -= dt * 3.4; if (plate.k <= 0.12) { plate.k = 0.12; plate.shown = plate.want; } } else plate.k = Math.min(1, plate.k + dt * 1.5);
    plate.lit = true; rows.forEach((r, i) => r.classList.toggle('is-active', i === plate.want)); } else if (rows.length && plate.lit) { plate.lit = false; rows.forEach(r => r.classList.remove('is-active')); }

  caps.forEach((c, i) => { const o = 1 - smooth(0.2, 0.42, Math.abs(S.f - i)); c.style.opacity = o; c.classList.toggle('live', o > 0.6); });
  const active = Math.min(5, Math.floor(carve * 6.001)); steps.forEach((li, i) => li.classList.toggle('on', carve > 0.01 && i <= active));
  scn.textContent = Math.round(f) + 1;

  // --- camera ---
  const k = Math.min(5, Math.floor(f)), u = smooth(0.16, 0.84, f - k), A = KEYS[k], B = KEYS[k + 1];
  let eye = mix3(A.e, B.e, u), tgt = mix3(A.t, B.t, u), pan = lerp(A.pan, B.pan, u), yaw = lerp(A.yaw, B.yaw, u);
  const dir = Math.hypot(eye[0], eye[2]) || 1, arc = Math.sin(u * Math.PI) * A.lift; eye[0] += eye[0] / dir * arc; eye[2] += eye[2] / dir * arc; // swing out (or push in) while travelling
  const rideY = lerp(0, -1.9, carve) * (f >= 2.6 && f < 3.9 ? smooth(2.6, 3.0, f) * (1 - smooth(3.6, 3.9, f)) : 0);
  eye[1] += rideY; tgt[1] += rideY;                                                                                                             // the camera follows the cut down the body
  yaw += Math.sin(t * 0.25) * 0.05 + carve * 0.9 * (1 - smooth(3.6, 4.0, f)) + (S.f - 4) * 0.5 * smooth(3.45, 3.85, f) * (1 - smooth(4.35, 4.75, f));
  if (window.look) { eye = window.look.e.slice(); tgt = window.look.t.slice(); pan = window.look.pan || 0; yaw = window.look.yaw || 0; }   // for testing: a fixed camera
  if (!wide) { const far = lerp(1.35, 2.15, smooth(5.3, 6, f)), drop = lerp(0.55, 0.9, smooth(0.3, 1, f)) * (1 - 0.85 * smooth(3.5, 3.95, f) * (1 - smooth(4.3, 4.8, f))) + 2.0 * smooth(5.3, 6, f); pan = 0; eye = eye.map(v => v * far); eye[1] -= drop; tgt[1] -= drop; }   // a tall screen: stand further back (much further for the building) and lift the figure into the clear part
  eye[0] += S.px * 0.35; eye[1] += S.py * 0.25; eye[0] += Math.sin(t * 0.21) * 0.04;
  const b = basis(eye, tgt); eye = eye.map((v, i) => v - b.x[i] * pan);
  window.__cam = { f, eye: eye.slice(), tgt: tgt.slice(), yaw, pan };   // for testing: read back what the camera is doing
  const vp = mul4(persp(FOV, w / h, 0.08, 80), view(eye, b)), rot = rotY(yaw), off = [0, 0, 0];
  // the finish: the key light swings round to the side the face is turned to (she looks toward the text) and drops a little, so the face is lit, not in shadow
  const fin = smooth(3.45, 3.95, f) * (1 - smooth(4.4, 4.75, f)), keyA = 0.7 + fin * (1.6 + clamp(S.f - 4, -0.5, 0.5) * 0.5);
  const dist = Math.hypot(...eye), key = [Math.cos(keyA) * 0.9, 0.7 - 0.2 * fin, Math.sin(keyA) * 0.9];

  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);

  // floor: light pool and shadow (gone once the building takes over)
  gl.useProgram(fx.p); gl.uniformMatrix4fv(fx.u.uVP, false, vp); gl.uniform1f(fx.u.uT, t); gl.uniform3f(fx.u.uFig, 0, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(fxV);
  gl.uniform1f(fx.u.uMode, 1); gl.uniform1f(fx.u.uAmt, 1 - built); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, shaftCount * 2);

  gl.useProgram(stone.p); gl.uniformMatrix4fv(stone.u.uVP, false, vp); gl.uniform3fv(stone.u.uEye, eye); gl.uniform3fv(stone.u.uKey, key); gl.uniform1f(stone.u.uFog, wide ? 1 : 1 + 1.1 * smooth(5.3, 6, f));
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texN); gl.uniform1i(stone.u.uNormalMap, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA); gl.uniform1i(stone.u.uAOMap, 1);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texC); gl.uniform1i(stone.u.uAlbedoMap, 2);
  const drawStone = (v, o) => { gl.uniformMatrix3fv(stone.u.uRot, false, o.rot); gl.uniform3fv(stone.u.uOff, o.off); gl.uniform1f(stone.u.uSolid, o.solid); gl.uniform1f(stone.u.uInv, o.inv || 0);
    gl.uniform1f(stone.u.uCut, o.cut || 0); gl.uniform1f(stone.u.uAlpha, o.alpha ?? 1); gl.uniform1f(stone.u.uRough, o.rough || 0); gl.uniform1f(stone.u.uGlow, o.glow ?? 1); gl.uniform1f(stone.u.uRim, o.rim ?? 0.35); gl.uniform1f(stone.u.uMason, o.mason || 0); gl.uniform1f(stone.u.uDetail, o.detail || 0);
    gl.uniform1f(stone.u.uHasMap, o.maps || 0); gl.uniform1f(stone.u.uHasAlbedo, o.maps ? albedo : 0); gl.uniform3fv(stone.u.uTint, o.tint || [1, 1, 1]); gl.uniform1f(stone.u.uYmin, o.y0); gl.uniform1f(stone.u.uYmax, o.y1);
    gl.bindVertexArray(v.vao);
    if (o.whole && (o.alpha ?? 1) < 0.99) { gl.disable(gl.BLEND); gl.depthMask(true); gl.colorMask(false, false, false, false); gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_INT, 0); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); }
    if ((o.alpha ?? 1) < 0.99) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
    gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_INT, 0); gl.depthFunc(gl.LESS); };

  if (built > 0.001) drawStone(facV, { rot: I3, off: [0, 0, -0.35], solid: built, tint: [0.56, 0.6, 0.7].map(v => v * (wide ? 1 : 1.5)), rough: 0.85, mason: 1, glow: 0.2, rim: 0.1, y0: min[1] - 1.3, y1: max[1] + 5.2 });
  const dim = (1 - sil * 0.9) * (1 + 0.55 * fin) * (wide ? 1 : 1 + 0.5 * built), blockA = lerp(0.16 * ghost, 0.88, smooth(0, 0.08, carve));
  if (carve > 0.001 && away < 0.985) drawStone(figV, { rot, off, solid: carve, inv: 1, maps, detail: 1, alpha: 1 - away, whole: 1, tint: [dim, dim, dim], rim: 0.35 + sil * 1.4, y0: min[1], y1: max[1] });
  if (carve < 0.999 && blockA > 0.004) drawStone(blockV, { rot, off, solid: Math.min(1, carve * 1.12), inv: 1, cut: 1, alpha: blockA, tint: [0.62, 0.66, 0.76], rough: 1, rim: 0.5, y0: min[1], y1: max[1] + 0.12 });

  // the wireframe: a scan band sweeps the dust figure, and later rides just ahead of the cut, showing the mesh inside the stone
  const scanA = (0.55 + 0.45 * smooth(0.5, 1.0, f)) * (1 - smooth(1.55, 2.0, f)) * gather, cutA = smooth(0.02, 0.1, carve) * (1 - smooth(0.9, 0.99, carve));
  if (scanA + cutA > 0.003) { const H = max[1] - min[1], cutY = lerp(min[1], max[1], clamp(1 - (carve * 1.5 - 0.39) / 0.72));
    gl.useProgram(wire.p); gl.uniformMatrix4fv(wire.u.uVP, false, vp); gl.uniformMatrix3fv(wire.u.uRot, false, rot); gl.uniform3fv(wire.u.uOff, off);
    gl.uniform1f(wire.u.uBand, cutA > 0 ? cutY - 0.12 : min[1] + H * (0.5 + 0.5 * Math.sin(t * 0.55))); gl.uniform1f(wire.u.uWidth, cutA > 0 ? 0.22 : 0.3);
    gl.uniform1f(wire.u.uAmt, (cutA > 0 ? cutA * 0.55 : scanA * 0.5)); gl.uniform1f(wire.u.uBase, cutA > 0 ? 0 : 0.07);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(wireV); gl.drawElements(gl.LINES, wires.length, gl.UNSIGNED_INT, 0); }

  // the measure: instruments drawn in light around the figure
  if (drawn > 0.002) { gl.useProgram(line.p); gl.uniformMatrix4fv(line.u.uVP, false, vp); gl.uniformMatrix3fv(line.u.uRot, false, rot); gl.uniform3fv(line.u.uOff, off); gl.uniform1f(line.u.uDraw, drawn);
    gl.uniform3f(line.u.uCol, 0.34, 0.62, 1.0); gl.uniform1f(line.u.uPulse, 1); gl.uniform1f(line.u.uScan, reduce ? 0.45 : 0.1 + 0.72 * ((t * 0.22) % 1));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(lineV); gl.drawArrays(gl.LINES, 0, measure.length / 4); }

  // the strings arrive once the carving has passed them
  const strung = smooth(3.3, 3.95, f) * (1 - sil * 0.75) * (1 - away);
  if (STR.length && strung > 0.002) { gl.useProgram(line.p); gl.uniformMatrix4fv(line.u.uVP, false, vp); gl.uniformMatrix3fv(line.u.uRot, false, rot); gl.uniform3fv(line.u.uOff, off); gl.uniform1f(line.u.uDraw, strung); gl.uniform3f(line.u.uCol, 1.0, 0.77, 0.42); gl.uniform1f(line.u.uPulse, 0); gl.uniform1f(line.u.uScan, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(strV); gl.drawArrays(gl.LINES, 0, STR.length / 4); }

  // the carving: chips fly from the cut
  if (carve > 0.001 && carve < 0.999) { gl.useProgram(chip.p); gl.uniformMatrix4fv(chip.u.uVP, false, vp); gl.uniformMatrix3fv(chip.u.uRot, false, rot); gl.uniform3fv(chip.u.uOff, off);
    gl.uniform3f(chip.u.uSize, (max[0] - min[0]) / 2 + 0.14, 0, (max[2] - min[2]) / 2 + 0.14); gl.uniform1f(chip.u.uCarve, carve); gl.uniform1f(chip.u.uT, t); gl.uniform1f(chip.u.uPx, dpr); gl.uniform1f(chip.u.uYmin, min[1]); gl.uniform1f(chip.u.uYmax, max[1]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(chipV); gl.drawArrays(gl.POINTS, 0, CHIPS); }

  // shafts of light
  gl.useProgram(fx.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(fxV);
  gl.uniform1f(fx.u.uMode, 0); gl.uniform1f(fx.u.uAmt, 1 - built * 0.6); gl.drawElements(gl.TRIANGLES, shaftCount, gl.UNSIGNED_SHORT, 0);

  // the dust: first on the figure, then, at the end, on the piece that has not been made yet
  const onNext = f > 5.3, onPlate = !onNext && gal > 0.01, face = rotY(Math.atan2(b.z[0], b.z[2]));   // the plate turns to face the camera
  gl.useProgram(dust.p); gl.uniformMatrix4fv(dust.u.uVP, false, vp);
  gl.uniformMatrix3fv(dust.u.uRot, false, onNext ? I3 : onPlate ? face : rot); gl.uniform3fv(dust.u.uOff, onNext ? [BAY, 0, -0.1] : onPlate ? [-b.x[0] * 0.22, 0, -b.x[2] * 0.22] : off); gl.uniform3f(dust.u.uCentre, 0, 0.2, 0);
  gl.uniform1f(dust.u.uSolid, onNext || onPlate ? 0 : carve); gl.uniform1f(dust.u.uInv, 1); gl.uniform1f(dust.u.uYmin, min[1]); gl.uniform1f(dust.u.uYmax, max[1]);
  gl.uniform1f(dust.u.uForm, onNext ? next : onPlate ? gal * plate.k * plate.k * (3 - 2 * plate.k) : gather); gl.uniform1f(dust.u.uFade, onNext ? smooth(5.3, 5.6, f) : 1);
  gl.uniform2f(dust.u.uHalf, halfW, 4.2); gl.uniform3f(dust.u.uPtr, eye[0] + b.x[0] * S.px * dist * 0.5 - b.z[0] * dist, eye[1] + S.py * dist * 0.3 - b.z[1] * dist, S.on);
  gl.uniform1f(dust.u.uT, t); gl.uniform1f(dust.u.uD, dist); gl.uniform1f(dust.u.uPx, dpr * Math.max(1, h / 820));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); if (onPlate) gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(onNext && dust2VAO ? dust2VAO : onPlate ? plateVAO[plate.shown] : dustVAO); gl.drawArrays(gl.POINTS, 0, N); gl.depthMask(true);
  placeTags(vp, rot, f);
  if (wantCapture) doCapture();
  requestAnimationFrame(frame);
}
build(); requestAnimationFrame(frame);
