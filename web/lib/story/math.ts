/** Small numeric helpers and the camera matrices. Ported unchanged from the prototype's story.js. */

export type Vec3 = [number, number, number];
export type Mat3 = number[];
export type Mat4 = ArrayLike<number>;

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix3 = (a: readonly number[], b: readonly number[], t: number): Vec3 =>
  a.map((v, i) => lerp(v, b[i], t)) as Vec3;

export function persp(fov: number, asp: number, n: number, f: number): number[] {
  const t = 1 / Math.tan(fov / 2);
  return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
}

export interface Basis {
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

export function basis(e: readonly number[], c: readonly number[]): Basis {
  let z: Vec3 = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
  const zl = Math.hypot(...z);
  z = z.map((v) => v / zl) as Vec3;
  let x: Vec3 = [z[2], 0, -z[0]];
  const xl = Math.hypot(...x) || 1;
  x = x.map((v) => v / xl) as Vec3;
  return { x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z };
}

export function view(e: readonly number[], b: Basis): number[] {
  const { x, y, z } = b;
  return [
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]),
    -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]),
    -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]),
    1,
  ];
}

export function mul4(a: Mat4, b: Mat4): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

export const rotY = (a: number): Mat3 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
};
export const I3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
