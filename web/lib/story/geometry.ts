/**
 * Procedural geometry for the story scene: the stone block, the gothic facade, the stand-in column,
 * the measure lines, surface scattering and the wireframe edge list.
 * Ported from the prototype's story.js; every constant is unchanged.
 */
import { lerp, smooth } from './math';

type P3 = readonly [number, number, number] | readonly number[];

export interface MeshMeta {
  name?: string;
  indexType?: 'uint16' | 'uint32';
  normalMap?: string;
  aoMap?: string;
  albedoMap?: string;
  maps2k?: { normalMap?: string; aoMap?: string; albedoMap?: string };
  mapSize?: number;
  sourceTriangles?: number;
}

/** Positions, normals, optional UVs and a triangle index. */
export interface Mesh {
  pos: Float32Array;
  nrm: Float32Array;
  uv?: Float32Array;
  idx: Uint32Array;
}

/** A mesh loaded from public/assets/<model>/. */
export interface LoadedMesh extends Mesh {
  uv: Float32Array;
  base: string;
  meta: MeshMeta;
}

export class Geo {
  p: number[] = [];
  n: number[] = [];
  i: number[] = [];

  quad(a: P3, b: P3, c: P3, d: P3, n: P3): void {
    const o = this.p.length / 3;
    for (const v of [a, b, c, d]) {
      this.p.push(...v);
      this.n.push(...n);
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]); this.quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0]);
    this.quad([x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [0, 0, 1]); this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]);
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]); this.quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0]);
  }

  arch(cx: number, cy: number, z: number, ri: number, ro: number, d: number, seg = 28, sweep = Math.PI): void {
    for (let s = 0; s < seg; s++) {
      const a0 = (sweep * s) / seg, a1 = (sweep * (s + 1)) / seg, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const P = (r: number, c: number, sn: number, zz: number): P3 => [cx + r * c, cy + r * sn, zz];
      this.quad(P(ri, c0, s0, z), P(ro, c0, s0, z), P(ro, c1, s1, z), P(ri, c1, s1, z), [0, 0, 1]);
      this.quad(P(ri, c1, s1, z), P(ri, c1, s1, z - d), P(ri, c0, s0, z - d), P(ri, c0, s0, z), [-(c0 + c1) / 2, -(s0 + s1) / 2, 0]);
      this.quad(P(ro, c0, s0, z), P(ro, c0, s0, z - d), P(ro, c1, s1, z - d), P(ro, c1, s1, z), [(c0 + c1) / 2, (s0 + s1) / 2, 0]);
    }
  }

  apse(cx: number, y0: number, y1: number, zf: number, r: number, seg = 20, k = 1): void {
    const P = (a: number, y: number): P3 => [cx + Math.cos(a) * r, y, zf - Math.sin(a) * r];
    for (let s = 0; s < seg; s++) {
      const a0 = (Math.PI * s) / seg, a1 = (Math.PI * (s + 1)) / seg, am = (a0 + a1) / 2;
      this.quad(P(a1, y0), P(a1, y1), P(a0, y1), P(a0, y0), [-Math.cos(am), 0, Math.sin(am)]);
      for (let t = 0; t < 8; t++) {
        const b0 = ((Math.PI / 2) * t) / 8, b1 = ((Math.PI / 2) * (t + 1)) / 8, bm = (b0 + b1) / 2;
        const S = (a: number, b: number): P3 => [cx + Math.cos(a) * Math.cos(b) * r, y1 + Math.sin(b) * r * k, zf - Math.sin(a) * Math.cos(b) * r];
        this.quad(S(a1, b0), S(a1, b1), S(a0, b1), S(a0, b0), [-Math.cos(am) * Math.cos(bm), -Math.sin(bm), Math.sin(am) * Math.cos(bm)]);
      }
    }
  }

  q(a: P3, b: P3, c: P3, d: P3, n: P3, flip: boolean): void {
    if (flip) this.quad(d, c, b, a, n);
    else this.quad(a, b, c, d, n);
  }

  /** A pointed (equilateral) arch: two arcs, each struck from the opposite springing point.
   *  t0..t1 is the band of the moulding, xe the wall line the spandrel fills out to. */
  pointed(cx: number, sy: number, z: number, hw: number, t0: number, t1: number, d: number, fill = 0, seg = 16): void {
    for (const sd of [1, -1]) {
      const x0 = cx + sd * hw, ri = 2 * hw + t0, ro = 2 * hw + t1, ai = Math.acos(hw / ri), ao = Math.acos(hw / ro), xe = cx - sd * (hw + fill);
      const P = (r: number, a: number, zz: number): P3 => [x0 - sd * r * Math.cos(a), sy + r * Math.sin(a), zz];
      for (let s = 0; s < seg; s++) {
        const u0 = s / seg, u1 = (s + 1) / seg, am = ((u0 + u1) / 2) * ai;
        this.q(P(ri, u0 * ai, z), P(ro, u0 * ao, z), P(ro, u1 * ao, z), P(ri, u1 * ai, z), [0, 0, 1], sd > 0);
        this.q(P(ri, u1 * ai, z), P(ri, u1 * ai, z - d), P(ri, u0 * ai, z - d), P(ri, u0 * ai, z), [sd * Math.cos(am), -Math.sin(am), 0], sd > 0);
        if (fill) {
          const A = P(ro, u0 * ao, z - 0.03), D = P(ro, u1 * ao, z - 0.03);
          this.q(A, [xe, A[1], z - 0.03], [xe, D[1], z - 0.03], D, [0, 0, 1], sd > 0);
        }
      }
    }
  }

  /** A four-sided outline (counter-clockwise, seen from the front) pushed back from z0 to z1. */
  prism(pts: readonly (readonly number[])[], z0: number, z1: number): void {
    const f = pts.map((p) => [p[0], p[1], z0]);
    this.quad(f[0], f[1], f[2], f[3], [0, 0, 1]);
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      this.quad([a[0], a[1], z0], [a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [dy / l, -dx / l, 0]);
    }
  }

  beam(x0: number, y0: number, x1: number, y1: number, th: number, z0: number, z1: number): void {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = ((-dy / l) * th) / 2, ny = ((dx / l) * th) / 2;
    this.prism([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], z0, z1);
  }

  spire(cx: number, y0: number, cz: number, s: number, hgt: number): void {
    const c: P3[] = [[cx - s, y0, cz + s], [cx + s, y0, cz + s], [cx + s, y0, cz - s], [cx - s, y0, cz - s]], top: P3 = [cx, y0 + hgt, cz], l = Math.hypot(hgt, s);
    [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]].forEach((hd, i) => this.quad(c[i], c[(i + 1) % 4], top, top, [(hd[0] * hgt) / l, s / l, (hd[2] * hgt) / l]));
  }

  done(): Mesh {
    return { pos: new Float32Array(this.p), nrm: new Float32Array(this.n), idx: new Uint32Array(this.i) };
  }
}

export function vnoise(x: number, y: number, z: number): number {
  const h = (a: number, b: number, c: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  return lerp(
    lerp(lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u), lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    lerp(lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

/** The rough stone block the figure is carved from. */
export function buildBlock(min: readonly number[], max: readonly number[]): Mesh {
  const g = new Geo(), G = 26, pad = 0.14, lo = [min[0] - pad, min[1], min[2] - pad], hi = [max[0] + pad, max[1] + 0.12, max[2] + pad];
  const faces: [number, number, number, number][] = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  for (const [ax, ua, va, sd] of faces) {
    const o = g.p.length / 3;
    for (let j = 0; j <= G; j++)
      for (let i = 0; i <= G; i++) {
        const q = [0, 0, 0];
        q[ua] = lerp(lo[ua], hi[ua], i / G); q[va] = lerp(lo[va], hi[va], j / G); q[ax] = sd > 0 ? hi[ax] : lo[ax];
        const amp = 0.08 * smooth(0, 0.12, Math.min(i, G - i, j, G - j) / G);
        q[ax] += sd * amp * (vnoise(q[0] * 2.3, q[1] * 2.3, q[2] * 2.3) + 0.5 * vnoise(q[0] * 7, q[1] * 7, q[2] * 7) - 0.6);
        g.p.push(...q); g.n.push(0, 0, 0);
      }
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const a = o + j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1;
        g.i.push(a, b, c, b, d, c);
      }
  }
  const mid = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  for (let t = 0; t < g.i.length; t += 3) {
    const a = g.i[t] * 3, b = g.i[t + 1] * 3, c = g.i[t + 2] * 3, p = g.p;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * (p[a] - mid[0]) + ny * (p[a + 1] - mid[1]) + nz * (p[a + 2] - mid[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const k of [a, b, c]) { g.n[k] += nx; g.n[k + 1] += ny; g.n[k + 2] += nz; }
  }
  for (let k = 0; k < g.n.length; k += 3) {
    const l = Math.hypot(g.n[k], g.n[k + 1], g.n[k + 2]) || 1;
    g.n[k] /= l; g.n[k + 1] /= l; g.n[k + 2] /= l;
  }
  return g.done();
}

export const BAY = 2.7;

/** The closing building: the front of a gothic hall. Three niches under pointed arches, buttresses carrying pinnacles, a gable over each bay. */
export function buildFacade(floor: number): Mesh {
  const g = new Geo(), R = 0.98, spring = floor + 2.45, T1 = 0.14, T2 = 0.3, zf = 0.55, W = BAY * 3 + 1.0;
  const apex = spring + Math.sqrt((2 * R + T2) ** 2 - R * R), wallTop = apex + 0.5;
  for (const bx of [-BAY, 0, BAY]) {
    const mid = bx === 0, peak = wallTop + (mid ? 2.1 : 1.35);
    g.apse(bx, floor, spring, zf - 0.25, R, 20, 1.8);                                                    // the niche, with a pointed vault
    g.box(bx, floor - 0.16, zf + 0.12, 2.3, 0.32, 1.3); g.box(bx, floor - 0.42, zf + 0.02, 2.05, 0.2, 1.05);   // the plinth the figure stands on
    g.pointed(bx, spring, zf, R, 0, T1, 0.3); g.pointed(bx, spring, zf + 0.09, R, T1, T2, 0.12, T2);            // two orders of moulding
    for (const sd of [-1, 1]) {
      g.box(bx + sd * (R + T2 / 2), (floor + spring) / 2, zf - 0.1, T2, spring - floor, 0.32);   // jambs
      g.box(bx + sd * (R + 0.07), (floor + spring) / 2, zf + 0.1, 0.09, spring - floor, 0.09);   // a slim shaft on each jamb
      g.box(bx + sd * (R + 0.07), spring + 0.05, zf + 0.1, 0.17, 0.1, 0.17);                     // its capital
      g.beam(bx + sd * (BAY / 2 - 0.2), spring + 0.9, bx, peak, 0.13, zf + 0.2, zf + 0.02);       // the gable
    }
    g.prism([[bx - 0.62, wallTop + 0.06], [bx + 0.62, wallTop + 0.06], [bx, peak - 0.1], [bx, peak - 0.1]], zf + 0.06, zf - 0.1);
    g.arch(bx, apex + 0.52, zf + 0.1, 0.17, 0.25, 0.1, 24, Math.PI * 2);                                       // an oculus in the gable
    g.spire(bx, peak - 0.04, zf + 0.11, 0.07, 0.42);
  }
  g.box(0, (apex + wallTop) / 2 - 0.02, zf - 0.11, W, wallTop - apex + 0.2, 0.2);                              // wall above the arches
  for (const px of [-BAY * 1.5, -BAY / 2, BAY / 2, BAY * 1.5]) {                                               // buttresses, stepping back as they rise
    g.box(px, (floor + spring) / 2 - 0.2, zf + 0.16, 0.56, spring - floor + 0.4, 0.62); g.box(px, spring + 0.06, zf + 0.2, 0.64, 0.1, 0.7);
    g.box(px, (spring + wallTop) / 2 + 0.1, zf + 0.08, 0.44, wallTop - spring, 0.46); g.box(px, wallTop + 0.16, zf + 0.1, 0.52, 0.1, 0.54);
    g.box(px, wallTop + 0.6, zf + 0.08, 0.28, 0.8, 0.28); g.box(px, wallTop + 1.02, zf + 0.08, 0.36, 0.07, 0.36); g.spire(px, wallTop + 1.05, zf + 0.08, 0.15, 1.15);
    for (const sx of [-0.1, 0.1]) g.box(px + sx, (floor + spring) / 2, zf + 0.49, 0.06, spring - floor, 0.06);  // clustered shafts on the face
    g.box(px, (floor + wallTop) / 2, zf - 0.3, BAY - 2 * R + (Math.abs(px) > BAY ? 1.0 : 0), wallTop - floor + 0.4, 0.1);
  }
  g.box(0, wallTop + 0.05, zf + 0.02, W + 0.1, 0.12, 0.42);                                                    // string course
  g.box(0, floor - 0.66, zf + 0.2, W + 0.4, 0.3, 1.5); g.box(0, floor - 0.92, zf + 0.45, W + 0.9, 0.24, 2.0); g.box(0, floor - 1.14, zf + 0.7, W + 1.4, 0.22, 2.5);   // steps
  return g.done();
}

/** A stand-in figure (a column), used when the model cannot be loaded. */
export function buildColumn(): Mesh {
  const g = new Geo(), SEG = 96, rings: [number, number][] = [];
  const add = (y0: number, y1: number, n: number, rf: (u: number) => number) => { for (let i = 0; i <= n; i++) rings.push([lerp(y0, y1, i / n), rf(i / n)]); };
  add(-1.27, -1.1, 6, (u) => 0.5 + 0.08 * Math.sin(Math.PI * u)); add(-1.1, 1.05, 40, (u) => 0.42 - 0.06 * u); add(1.05, 1.27, 8, (u) => 0.36 + 0.2 * u);
  for (let r = 0; r < rings.length - 1; r++)
    for (let s = 0; s < SEG; s++) {
      const a0 = (s / SEG) * 6.2832, a1 = ((s + 1) / SEG) * 6.2832, [y0, r0] = rings[r], [y1, r1] = rings[r + 1], am = (a0 + a1) / 2;
      g.quad([Math.cos(a0) * r0, y0, Math.sin(a0) * r0], [Math.cos(a0) * r1, y1, Math.sin(a0) * r1], [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], [Math.cos(a1) * r0, y0, Math.sin(a1) * r0], [Math.cos(am), 0, Math.sin(am)]);
    }
  g.box(0, -1.335, 0, 1.26, 0.13, 1.26); g.box(0, 1.335, 0, 1.2, 0.13, 1.2);
  return g.done();
}

/** Number of level cross-sections in the measure. */
export const SLICES = 16;

/**
 * The measure, done the way software does it: the mesh is cut into level cross-sections (every line is a real outline
 * of the model at that height), boxed by its bounds with brackets at the corners, and given a ruled height scale and an
 * axis marker. Each vertex carries its place in the drawing order, which a scan pulse then travels along.
 * Layout: x, y, z, order per vertex; two vertices per line.
 */
export function buildMeasure(mesh: Mesh, min: readonly number[], max: readonly number[]): Float32Array {
  const v: number[] = [], { pos, idx } = mesh, H = max[1] - min[1];
  const seg = (a: readonly number[], b: readonly number[], t0: number, t1?: number) => v.push(...a, t0, ...b, t1 ?? t0);
  for (let k = 0; k < SLICES; k++) {
    const y = min[1] + (H * (k + 0.5)) / SLICES, t = 0.12 + (0.66 * k) / (SLICES - 1);
    for (let i = 0; i < idx.length; i += 3) {
      const p = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], d = p.map((o) => pos[o + 1] - y), hit: number[][] = [];
      for (let e = 0; e < 3; e++) {
        const i0 = e, i1 = (e + 1) % 3;
        if (d[i0] > 0 !== d[i1] > 0) {
          const u = d[i0] / (d[i0] - d[i1]);
          hit.push([lerp(pos[p[i0]], pos[p[i1]], u), y, lerp(pos[p[i0] + 2], pos[p[i1] + 2], u)]);
        }
      }
      if (hit.length === 2) seg(hit[0], hit[1], t);
    }
  }
  const pad = 0.1, lo = [min[0] - pad, min[1], min[2] - pad], hi = [max[0] + pad, max[1] + pad, max[2] + pad], L = 0.2;
  for (const cx of [0, 1]) for (const cy of [0, 1]) for (const cz of [0, 1]) {   // corner brackets
    const c = [cx ? hi[0] : lo[0], cy ? hi[1] : lo[1], cz ? hi[2] : lo[2]];
    for (let ax = 0; ax < 3; ax++) { const e = c.slice(); e[ax] += ([cx, cy, cz][ax] ? -1 : 1) * L; seg(c, e, 0.02, 0.08); }
  }
  for (const [x, z] of [[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]])   // dashed uprights
    for (let j = 0; j < 14; j++) { const y0 = lerp(lo[1] + L, hi[1] - L, j / 14), y1 = lerp(lo[1] + L, hi[1] - L, (j + 0.45) / 14); seg([x, y0, z], [x, y1, z], 0.1 + (0.6 * j) / 14); }
  const rx = hi[0] + 0.16, rz = hi[2]; seg([rx, lo[1], rz], [rx, hi[1] - pad, rz], 0.05, 0.85);   // the height scale
  for (let j = 0; j <= 14; j++) { const y = lerp(lo[1], hi[1] - pad, j / 14); seg([rx, y, rz], [rx + (j % 7 === 0 ? 0.12 : 0.06), y, rz], 0.08 + (0.75 * j) / 14); }
  const o = [lo[0], lo[1] + 0.004, hi[2]]; seg(o, [o[0] + 0.45, o[1], o[2]], 0.0, 0.06); seg(o, [o[0], o[1] + 0.45, o[2]], 0.0, 0.06); seg(o, [o[0], o[1], o[2] - 0.45], 0.0, 0.06);   // axis marker
  return new Float32Array(v);
}

/** n points spread over the mesh surface by area, with interpolated normals. */
export function scatter(mesh: Mesh, n: number): { P: Float32Array; N: Float32Array } {
  const { pos, nrm, idx } = mesh, T = idx.length / 3, cum = new Float64Array(T);
  let total = 0;
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; cum[t] = total;
  }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.random() * total;
    let lo = 0, hi = T - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    const a = idx[lo * 3] * 3, b = idx[lo * 3 + 1] * 3, c = idx[lo * 3 + 2] * 3;
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = pos[a + k] * w + pos[b + k] * u + pos[c + k] * v; N[i * 3 + k] = nrm[a + k] * w + nrm[b + k] * u + nrm[c + k] * v; }
  }
  return { P, N };
}

/** Every edge of a triangle mesh once, for the wireframe. */
export function edgesOf(idx: Uint32Array): Uint32Array {
  const seen = new Set<number>(), out: number[] = [];
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)], key = a < b ? a * 1048576 + b : b * 1048576 + a;
      if (!seen.has(key)) { seen.add(key); out.push(a, b); }
    }
  return new Uint32Array(out);
}

/** The bounds of a position array. */
export function boundsOf(pos: Float32Array): { min: number[]; max: number[] } {
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i + k]); max[k] = Math.max(max[k], pos[i + k]); }
  return { min, max };
}
