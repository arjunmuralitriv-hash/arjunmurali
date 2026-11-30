/** Asset loading for the story scene: the baked figure, its maps, and the project marks turned into dust targets. */
import type { LoadedMesh, MeshMeta } from './geometry';

/** Load public/assets/<name>/ (mesh.json and four .bin buffers). Resolves null on any failure. */
export async function loadFigure(assetBase: string, name: string, signal: AbortSignal): Promise<LoadedMesh | null> {
  try {
    const base = `${assetBase}${name}/`;
    const res = await fetch(base + 'mesh.json', { signal });
    if (!res.ok) throw new Error(`${res.status}`);
    const meta = (await res.json()) as MeshMeta;
    const bin = async (f: string) => {
      const r = await fetch(base + f, { signal });
      if (!r.ok) throw new Error(`${r.status}`);
      return r.arrayBuffer();
    };
    const [p, n, u, i] = await Promise.all([bin('pos.bin'), bin('nrm.bin'), bin('uv.bin'), bin('idx.bin')]);
    const idx = meta.indexType === 'uint32' ? new Uint32Array(i) : new Uint32Array(new Uint16Array(i));
    return { pos: new Float32Array(p), nrm: new Float32Array(n), uv: new Float32Array(u), idx, base, meta };
  } catch {
    return null;
  }
}

/** Load an image into a mipmapped, anisotropically filtered texture. Resolves false on failure or once cancelled. */
export function loadTex(gl: WebGL2RenderingContext, tex: WebGLTexture, url: string, alive: () => boolean, onCancel: (fn: () => void) => void): Promise<boolean> {
  return new Promise((res) => {
    const im = new Image();
    onCancel(() => { im.onload = im.onerror = null; im.src = ''; res(false); });
    im.onload = () => {
      if (!alive()) return res(false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      res(true);
    };
    im.onerror = () => res(false);
    im.src = url;
  });
}

/* ---------- The gallery: each project's mark, formed in dust ---------- */

/** The plate the marks are formed on, in the figure's space. */
export const PLATE = { w: 0.68, h: 0.43, y: 0.22 } as const;

/**
 * Rasterise a drawing at 640x400 and return the 2D points where it is inked (x, y pairs on the plate),
 * plus a sprinkling of points along the plate's edge.
 */
export function artFrom(draw: (x: CanvasRenderingContext2D, W: number, H: number) => void): Float32Array {
  const W = 640, H = 400, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return new Float32Array(0);
  draw(x, W, H);
  const d = x.getImageData(0, 0, W, H).data, pts: number[] = [];
  let solid = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 250) solid++;
  // a logo saved on a flat background has no transparency to read: its mark is then whatever differs from the corner colour
  const flat = solid > W * H * 0.8, k = [d[0], d[1], d[2]], on = (i: number) => (flat ? Math.abs(d[i] - k[0]) + Math.abs(d[i + 1] - k[1]) + Math.abs(d[i + 2] - k[2]) > 90 : d[i + 3] > 110);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) if (on((py * W + px) * 4)) pts.push((px + Math.random() - 0.5) / W, (py + Math.random() - 0.5) / H);
  const out: number[] = [], mark = pts.length / 2, frame = Math.max(600, Math.round(mark * 0.16));
  for (let i = 0; i < mark; i++) out.push((pts[i * 2] - 0.5) * PLATE.w * 0.8, (0.5 - pts[i * 2 + 1]) * PLATE.h * 0.8 + PLATE.y);
  for (let i = 0; i < frame; i++) {   // the plate's edge
    const u = Math.random(), side = i % 4, fx = side === 0 ? -0.5 : side === 1 ? 0.5 : u - 0.5, fy = side === 2 ? -0.5 : side === 3 ? 0.5 : u - 0.5;
    out.push(fx * PLATE.w, fy * PLATE.h + PLATE.y);
  }
  return new Float32Array(out);
}

/** Until a logo is supplied, the project's name is set in the display face and used in its place. */
export const nameArt = (name: string, displayFamily: string): Float32Array => artFrom((x, W, H) => {
  const words = name.split(' '), lines: string[] = [];
  let cur = '';
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = 150;
  for (; size > 40; size -= 6) {
    x.font = `500 ${size}px ${displayFamily}`; lines.length = 0; cur = '';
    for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (cur && x.measureText(t).width > W * 0.94) { lines.push(cur); cur = wd; } else cur = t; }
    lines.push(cur);
    if (lines.length <= 3 && lines.every((l) => x.measureText(l).width <= W * 0.94) && lines.length * size * 1.08 <= H * 0.92) break;
  }
  lines.forEach((l, i) => x.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * size * 1.08));
});

/** A logo file as dust targets. crop is "x,y,w,h" as fractions of the image: keep only the project's own mark. */
export const logoArt = (src: string, crop: string | undefined, alive: () => boolean): Promise<Float32Array | null> => new Promise((res) => {
  const im = new Image();
  im.onerror = () => res(null);
  im.onload = () => {
    if (!alive()) return res(null);
    res(artFrom((x, W, H) => {
      const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, c = (crop || '0,0,1,1').split(',').map(Number), sx = c[0] * iw, sy = c[1] * ih, sw = c[2] * iw, sh = c[3] * ih, s = Math.min((W * 0.94) / sw, (H * 0.92) / sh);
      if (crop) { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); }
      x.drawImage(im, sx, sy, sw, sh, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
    }));
  };
  im.src = src;
});
