/**
 * The story: one scroll, seven scenes, keyed camera moves. Plain WebGL2, no libraries.
 * Ported from prototypes/story/story.js. Behaviour, constants and shader source are unchanged; what changed is the
 * packaging: no top-level await, no globals (test helpers only behind `debug`), everything torn down by dispose().
 */
import { getLenis } from '@/lib/motion/lenis-instance';
import { BAY, SLICES, boundsOf, buildBlock, buildColumn, buildFacade, buildMeasure, edgesOf, scatter, type Mesh, type MeshMeta } from './geometry';
import { GLKit, StoryError } from './gl';
import { loadFigure, loadTex, logoArt, nameArt } from './loaders';
import { I3, basis, clamp, lerp, mix3, mul4, persp, rotY, smooth, view, type Vec3 } from './math';
import { CHIP_FS, CHIP_VS, DUST_FS, DUST_VS, FX_FS, FX_VS, LINE_FS, LINE_VS, STONE_FS, STONE_VS, WIRE_FS, WIRE_VS } from './shaders';
import { Tags, type TagDef } from './tags';
import { FOV, KEYS, Timeline } from './timeline';

export interface StoryOptions {
  /** Where the page's [data-scene] sections, .work__row items and .steps li live. */
  root: ParentNode;
  /** An element to show a message in when the scene cannot start. */
  fail?: HTMLElement | null;
  /** Which baked figure to load from `${assetBase}<model>/`. */
  model?: string;
  /** Load the baked normal, AO and albedo maps (the prototype's ?maps=0 turns them off). */
  maps?: boolean;
  /** Base URL of the model folders. */
  assetBase?: string;
  /** The display font stack, used to set a project's name when its logo is missing. */
  displayFamily?: string;
  /** Expose the test helpers go, jump, look and __cam on window. */
  debug?: boolean;
  /** Aborting stops loading and disposes the scene. */
  signal?: AbortSignal;
}

export interface StoryHandle {
  /** False when the scene could not start (no WebGL2, or a shader failed). */
  readonly running: boolean;
  dispose(): void;
}

/** A fixed camera for testing: set window.look = { e, t, pan, yaw } (debug builds only). */
export interface LookOverride {
  e: number[];
  t: number[];
  pan?: number;
  yaw?: number;
}

declare global {
  interface Window {
    go?: (f: number) => void;
    jump?: (f: number) => void;
    look?: LookOverride;
    __cam?: { f: number; eye: number[]; tgt: number[]; yaw: number; pan: number };
  }
}

type Figure = Mesh & { base?: string; meta?: MeshMeta };
interface DustSet { vao: WebGLVertexArrayObject; bufs: WebGLBuffer[] }
interface StoneOpts {
  rot: number[]; off: number[]; solid: number; inv?: number; cut?: number; alpha?: number; rough?: number; glow?: number; rim?: number;
  mason?: number; detail?: number; maps?: number; tint?: number[]; y0: number; y1: number; whole?: number;
}

const NOOP: StoryHandle = { running: false, dispose() {} };

export async function startStory(cv: HTMLCanvasElement, opts: StoryOptions): Promise<StoryHandle> {
  const { root, fail, signal, debug = false } = opts;
  const MODEL = opts.model || 'terpsichore', assetBase = opts.assetBase ?? '/assets/';
  const displayFamily = opts.displayFamily || '"Shippori Mincho", Georgia, serif';
  const say = (msg: string) => { if (fail) { fail.textContent = msg; fail.style.display = 'block'; } };
  if (signal?.aborted) return NOOP;

  const gl = cv.getContext('webgl2', { antialias: true, alpha: true, depth: true, powerPreference: 'high-performance' });
  if (!gl) { say('This browser could not start WebGL2, so the storyboard cannot run here.'); return NOOP; }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const kit = new GLKit(gl), buf = kit.buf.bind(kit);

  /* ---------- lifetime: everything registered here is undone by dispose() ---------- */
  let disposed = false, raf = 0;
  const cleanups: (() => void)[] = [];
  const alive = () => !disposed;
  const listen = <K extends keyof WindowEventMap>(t: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, o); cleanups.push(() => t.removeEventListener(type, fn as EventListener, o));
  };
  const loads = new AbortController();
  const dispose = () => {
    if (disposed) return;
    disposed = true; cancelAnimationFrame(raf); loads.abort();
    for (const f of cleanups.splice(0).reverse()) f();
    kit.disposeAll();
  };
  signal?.addEventListener('abort', dispose, { once: true });
  cleanups.push(() => signal?.removeEventListener('abort', dispose));

  try {
    /* ======================= the figure: a baked low-poly model, or a stand-in ======================= */
    const figure: Figure = (await loadFigure(assetBase, MODEL, loads.signal)) ?? buildColumn();
    if (disposed) return NOOP;
    const { min, max } = boundsOf(figure.pos);
    const block = buildBlock(min, max), facade = buildFacade(min[1]), measure = buildMeasure(figure, min, max);
    const wires = edgesOf(figure.idx);
    // the piece that has not been made yet: a second figure, only ever shown as dust
    const OTHER = MODEL === 'giuliano' ? 'terpsichore' : 'giuliano';
    let figure2: Mesh | null = null;

    /* ======================= shaders ======================= */
    const dust = kit.program(DUST_VS, DUST_FS), stone = kit.program(STONE_VS, STONE_FS), line = kit.program(LINE_VS, LINE_FS), chip = kit.program(CHIP_VS, CHIP_FS), fx = kit.program(FX_VS, FX_FS), wire = kit.program(WIRE_VS, WIRE_FS);

    /* ======================= buffers ======================= */
    const vaoOf = (m: Mesh) => { const v = kit.vao(); buf(gl.ARRAY_BUFFER, m.pos, 0, 3); buf(gl.ARRAY_BUFFER, m.nrm, 1, 3); if (m.uv) buf(gl.ARRAY_BUFFER, m.uv, 2, 2); buf(gl.ELEMENT_ARRAY_BUFFER, m.idx); return { vao: v, count: m.idx.length }; };
    const figV = vaoOf(figure), blockV = vaoOf(block), facV = vaoOf(facade);
    // the lyre's strings: the scan has none (stone strings were never carved), so they are drawn in light, from the yoke down to the bar
    const STR: number[] = [];
    if (MODEL === 'terpsichore') for (let i = 0; i < 7; i++) { const u = i / 6; for (const dx of [0, 0.0022]) STR.push(lerp(0.297, 0.417, u) + dx, 0.806, 0.142, u * 0.5, lerp(0.318, 0.452, u) + dx, 0.258, 0.07, u * 0.5 + 0.3); }
    const strV = kit.vao(); buf(gl.ARRAY_BUFFER, new Float32Array(STR), 0, 4);
    const wireV = kit.vao(); buf(gl.ARRAY_BUFFER, figure.pos, 0, 3); buf(gl.ARRAY_BUFFER, figure.nrm, 1, 3); buf(gl.ELEMENT_ARRAY_BUFFER, wires);
    const lineV = kit.vao(); buf(gl.ARRAY_BUFFER, measure, 0, 4);
    const CHIPS = 2400, chipData = new Float32Array(CHIPS * 4).map(() => Math.random());
    const chipV = kit.vao(); buf(gl.ARRAY_BUFFER, chipData, 0, 4);
    // three shafts of light slanting down from the upper right, and one floor plane
    const fxP: number[] = [], fxU: number[] = [], fxI: number[] = [];
    const fxQuad = (a: number[], b: number[], c: number[], d: number[]) => { const o = fxP.length / 3; fxP.push(...a, ...b, ...c, ...d); fxU.push(0, 0, 1, 0, 1, 1, 0, 1); fxI.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const [x, z, wd] of [[1.6, -1.4, 2.6], [-0.4, 0.9, 1.9], [3.4, 0.4, 2.2]]) fxQuad([x + 5.2, 6.5, z], [x + 5.2 + wd, 6.5, z], [x - 3.2 + wd, -2.2, z], [x - 3.2, -2.2, z]);
    const shaftCount = fxI.length; fxQuad([-9, min[1] - 0.005, -9], [9, min[1] - 0.005, -9], [9, min[1] - 0.005, 9], [-9, min[1] - 0.005, 9]);
    const fxV = kit.vao(); buf(gl.ARRAY_BUFFER, new Float32Array(fxP), 0, 3); buf(gl.ARRAY_BUFFER, new Float32Array(fxU), 1, 2); buf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(fxI));

    // baked maps arrive after the first frame; the figure simply gains detail when they do
    let maps = 0, albedo = 0;
    const texN = kit.texture(), texA = kit.texture(), texC = kit.texture();
    const cancelOnDispose = (fn: () => void) => cleanups.push(fn);
    if (figure.meta?.normalMap && figure.base && opts.maps !== false) {
      // phones and small screens take the 2K set when one exists
      const meta = figure.meta, base = figure.base;
      const m: MeshMeta = (innerWidth < 820 && meta.maps2k) ? { ...meta, ...meta.maps2k } : meta;
      Promise.all([loadTex(gl, texN, base + m.normalMap, alive, cancelOnDispose), loadTex(gl, texA, base + (m.aoMap || m.normalMap), alive, cancelOnDispose)]).then(([a, b]) => { if (a && b && alive()) maps = 1; });
      if (m.albedoMap) loadTex(gl, texC, base + m.albedoMap, alive, cancelOnDispose).then((ok) => { if (ok && alive()) albedo = 1; });
    }

    let w = 0, h = 0, dpr = 1, N = 0, halfW = 9;
    let driftB: WebGLBuffer | null = null, rndB: WebGLBuffer | null = null;
    let dustVAO: DustSet | null = null, dust2VAO: DustSet | null = null, plateVAO: DustSet[] = [];
    const plateArt: Float32Array[] = [];
    const freeDust = (d: DustSet | null) => { if (d) { kit.deleteVao(d.vao); d.bufs.forEach((b) => kit.deleteBuffer(b)); } };

    // one cloud of dust per figure: the same grains, with different places to settle
    function dustFor(mesh: Mesh | null, given?: { P: Float32Array; N: Float32Array }): DustSet {
      const s = given || scatter(mesh as Mesh, N), v = kit.vao();
      for (const [b, loc, n] of [[driftB, 0, 3], [rndB, 1, 4]] as const) { gl!.bindBuffer(gl!.ARRAY_BUFFER, b); gl!.enableVertexAttribArray(loc); gl!.vertexAttribPointer(loc, n, gl!.FLOAT, false, 0, 0); }
      return { vao: v, bufs: [buf(gl!.ARRAY_BUFFER, s.P, 2, 3), buf(gl!.ARRAY_BUFFER, s.N, 3, 3)] };
    }
    function dustOn(pts: Float32Array): DustSet {
      const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), m = pts.length / 2;
      for (let i = 0; i < N; i++) { const j = Math.floor(Math.random() * m) * 2; P[i * 3] = pts[j]; P[i * 3 + 1] = pts[j + 1]; P[i * 3 + 2] = (Math.random() - 0.5) * 0.012; Nn[i * 3 + 2] = 1; }
      return dustFor(null, { P, N: Nn });
    }
    function build() {
      dpr = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); gl!.viewport(0, 0, cv.width, cv.height);
      N = w < 820 ? 30000 : 100000; halfW = 9;
      const drift = new Float32Array(N * 3), rnd = new Float32Array(N * 4);
      for (let i = 0; i < N; i++) { drift[i * 3] = (Math.random() * 2 - 1) * halfW; drift[i * 3 + 1] = (Math.random() * 2 - 1) * 4.2; drift[i * 3 + 2] = -5 + Math.random() * 9; for (let k = 0; k < 4; k++) rnd[i * 4 + k] = Math.random(); }
      // free the previous build's dust before replacing it (the prototype let these accumulate on resize)
      freeDust(dustVAO); freeDust(dust2VAO); plateVAO.forEach(freeDust); kit.deleteBuffer(driftB); kit.deleteBuffer(rndB);
      driftB = buf(gl!.ARRAY_BUFFER, drift); rndB = buf(gl!.ARRAY_BUFFER, rnd);
      dustVAO = dustFor(figure); dust2VAO = figure2 ? dustFor(figure2) : null; plateVAO = plateArt.length ? plateArt.map(dustOn) : [];
    }

    /* The gallery: each project's mark, formed in dust. A row may carry data-logo="/assets/logos/name.svg" (or .png);
       until a logo is supplied, the project's name is set in the display face and used in its place. */
    const rows = [...root.querySelectorAll<HTMLElement>('.work__row')];
    const plate = { want: 0, shown: 0, k: 1, hover: false, last: 0, lit: false };
    if (rows.length) (document.fonts?.ready ?? Promise.resolve()).then(async () => {
      for (const r of rows) {
        const name = r.querySelector('.work__title')?.textContent?.trim() || '', art = r.dataset.logo ? await logoArt(r.dataset.logo, r.dataset.crop, alive) : null;
        if (!alive()) return;
        plateArt.push(art && art.length > 2400 ? art : nameArt(name, displayFamily));
      }
      plateVAO = plateArt.map(dustOn);
      const pick = (i: number, by: boolean) => { plate.want = i; plate.hover = by; plate.last = performance.now(); };
      rows.forEach((r, i) => {
        listen(r, 'pointerenter', () => pick(i, true)); listen(r, 'pointerleave', () => { plate.hover = false; plate.last = performance.now(); });
        listen(r, 'focusin', () => pick(i, true)); listen(r, 'focusout', () => { plate.hover = false; });
      });
    });
    loadFigure(assetBase, OTHER, loads.signal).then((m) => { if (m && alive()) { figure2 = m; if (driftB) dust2VAO = dustFor(m); } });

    const steps = [...root.querySelectorAll<HTMLElement>('.steps li')];
    const S = { f: 0, px: 0, py: 0, tx: 0, ty: 0, on: 0, onT: 0 };
    const timeline = new Timeline([...root.querySelectorAll<HTMLElement>('[data-scene]')]);
    listen(window, 'pointermove', (e) => { S.tx = e.clientX / w * 2 - 1; S.ty = 1 - e.clientY / h * 2; S.onT = 1; });
    listen(document.documentElement, 'pointerleave', () => { S.onT = 0; });
    let rt: ReturnType<typeof setTimeout> | undefined;
    listen(window, 'resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });
    cleanups.push(() => clearTimeout(rt));
    const restoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    cleanups.push(() => { history.scrollRestoration = restoration; });

    if (debug) {
      window.go = (f) => scrollTo(0, timeline.scrollFor(f));
      window.jump = (f) => { const y = timeline.scrollFor(f), l = getLenis(); if (l) l.scrollTo(y, { immediate: true, force: true }); else scrollTo({ top: y, behavior: 'instant' }); S.f = f; };   // for testing: no easing, lands at once
      cleanups.push(() => { delete window.go; delete window.jump; delete window.look; delete window.__cam; });
    }

    let tags: Tags | null = null;
    if (timeline.hasSections) {
      const n = (v: number) => v.toLocaleString('en'), tris = figure.idx.length / 3, size = figure.meta?.mapSize || 4096;
      const credit: Record<string, string> = { terpsichore: 'CMA 1968.212', giuliano: 'SMK cast' };
      const defs: TagDef[] = ([
        [[0.05, 1.22, 0.1], -1, 0.45, 'Point cloud', n(innerWidth < 820 ? 30000 : 100000) + ' points', 'r'],
        [[-0.32, 0.25, 0.25], -1, 0.45, 'Source scan', credit[MODEL] || MODEL, 'l'],
        [[0.1, 1.0, 0.2], 0.7, 1.5, 'Wireframe', n(figure.pos.length / 3) + ' vertices', 'l'],
        [[0.3, -0.2, 0.3], 0.7, 1.5, 'Stone', 'not cut yet', 'l'],
        [[0, 1.4, 0], 1.6, 2.4, 'Bounds', `${(max[0] - min[0]).toFixed(2)} × ${(max[1] - min[1]).toFixed(2)} × ${(max[2] - min[2]).toFixed(2)}`, 'l'],
        [[-0.3, 0.2, 0.3], 1.6, 2.4, 'Cross-sections', SLICES + ' level cuts', 'l'],
        [[0.45, -0.3, 0.3], 2.6, 3.5, 'Mesh', n(tris) + ' triangles', 'r'],
        [[0.02, 1.2, 0.22], 3.7, 4.4, 'Normal map', `${size} × ${size}`, 'r'],
        [[-0.25, 0.55, 0.28], 3.7, 4.4, 'Ambient occlusion', 'baked from ' + n(figure.meta?.sourceTriangles || 0) + ' tri', 'r'],
        [[BAY, 1.55, 0], 5.75, 7, 'Next piece', credit[OTHER] + ' · point cloud', 'r', 1],
      ] satisfies TagDef[]).filter((d) => !d[4].includes('from 0 tri'));
      tags = new Tags(cv, defs);
      const t = tags; cleanups.push(() => t.remove());
    }
    cleanups.push(() => { rows.forEach((r) => r.classList.remove('is-active')); steps.forEach((li) => li.classList.remove('on')); });

    const t0 = performance.now();
    let last = t0;
    function frame(now: number) {
      if (disposed) return;
      const g = gl!;
      const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = reduce ? 0 : (now - t0) / 1000;
      const kd = reduce ? 1 : 1 - Math.exp(-dt * 3.6), kp = reduce ? 1 : 1 - Math.exp(-dt * 3);
      S.f += (timeline.storyAt() - S.f) * kd; S.px += (S.tx - S.px) * kp; S.py += (S.ty - S.py) * kp; S.on += (S.onT - S.on) * kp;
      const f = clamp(S.f, 0, 6), wide = w > 820;

      // --- what the story is doing at this point in the scroll ---
      const gather = reduce ? 1 : smooth(0.2, 3.2, (now - t0) / 1000), ghost = smooth(0.75, 1.3, f);   // the dust gathers into the figure as the page opens; the block only appears later, as a ghost around it
      const drawn = smooth(1.5, 2.05, f) * (1 - smooth(2.35, 2.62, f));
      const carve = smooth(2.5, 3.55, f);
      const sil = smooth(4.5, 5.0, f) * (1 - smooth(5.3, 5.7, f));
      const built = smooth(5.35, 6.0, f), next = smooth(5.62, 6.05, f);
      // the gallery: the figure steps out and the dust forms the mark of whichever project is picked
      const away = wide && plateVAO.length ? smooth(4.5, 4.72, f) * (1 - smooth(5.16, 5.3, f)) : 0;   // the figure steps out of the way first
      const gal = wide && plateVAO.length ? smooth(4.7, 4.95, f) * (1 - smooth(5.08, 5.18, f)) : 0;
      if (gal > 0.01) {
        if (!plate.hover && !reduce && now - plate.last > 3400) { plate.want = (plate.want + 1) % plateVAO.length; plate.last = now; }
        if (plate.want !== plate.shown) { plate.k -= dt * 3.4; if (plate.k <= 0.12) { plate.k = 0.12; plate.shown = plate.want; } } else plate.k = Math.min(1, plate.k + dt * 1.5);
        plate.lit = true; rows.forEach((r, i) => r.classList.toggle('is-active', i === plate.want));
      } else if (rows.length && plate.lit) { plate.lit = false; rows.forEach((r) => r.classList.remove('is-active')); }

      const active = Math.min(5, Math.floor(carve * 6.001)); steps.forEach((li, i) => li.classList.toggle('on', carve > 0.01 && i <= active));

      // --- camera ---
      const k = Math.min(5, Math.floor(f)), u = smooth(0.16, 0.84, f - k), A = KEYS[k], B = KEYS[k + 1];
      let eye: number[] = mix3(A.e, B.e, u), tgt: number[] = mix3(A.t, B.t, u), pan = lerp(A.pan, B.pan, u), yaw = lerp(A.yaw, B.yaw, u);
      const dir = Math.hypot(eye[0], eye[2]) || 1, arc = Math.sin(u * Math.PI) * A.lift; eye[0] += eye[0] / dir * arc; eye[2] += eye[2] / dir * arc; // swing out (or push in) while travelling
      const rideY = lerp(0, -1.9, carve) * (f >= 2.6 && f < 3.9 ? smooth(2.6, 3.0, f) * (1 - smooth(3.6, 3.9, f)) : 0);
      eye[1] += rideY; tgt[1] += rideY;                                                                                                             // the camera follows the cut down the body
      yaw += Math.sin(t * 0.25) * 0.05 + carve * 0.9 * (1 - smooth(3.6, 4.0, f)) + (S.f - 4) * 0.5 * smooth(3.45, 3.85, f) * (1 - smooth(4.35, 4.75, f));
      const look = debug ? window.look : undefined;
      if (look) { eye = look.e.slice(); tgt = look.t.slice(); pan = look.pan || 0; yaw = look.yaw || 0; }   // for testing: a fixed camera
      // a tall screen: stand further back (much further for the building), lift the figure into the clear part, and keep the finish on the face
      if (!wide) {
        const far = lerp(1.35, 2.15, smooth(5.3, 6, f));
        const drop = lerp(0.55, 0.9, smooth(0.3, 1, f)) * (1 - 0.85 * smooth(3.5, 3.95, f) * (1 - smooth(4.3, 4.8, f))) + 2.0 * smooth(5.3, 6, f);
        pan = 0; eye = eye.map((v) => v * far); eye[1] -= drop; tgt[1] -= drop;
      }
      eye[0] += S.px * 0.35; eye[1] += S.py * 0.25; eye[0] += Math.sin(t * 0.21) * 0.04;
      const b = basis(eye, tgt); eye = eye.map((v, i) => v - b.x[i] * pan);
      if (debug) window.__cam = { f, eye: eye.slice(), tgt: tgt.slice(), yaw, pan };   // for testing: read back what the camera is doing
      const vp = mul4(persp(FOV, w / h, 0.08, 80), view(eye, b)), rot = rotY(yaw), off = [0, 0, 0];
      // the finish: the key light swings round to the side the face is turned to (she looks toward the text) and drops a little, so the face is lit, not in shadow
      const fin = smooth(3.45, 3.95, f) * (1 - smooth(4.4, 4.75, f)), keyA = 0.7 + fin * (1.6 + clamp(S.f - 4, -0.5, 0.5) * 0.5);
      const dist = Math.hypot(...eye), key: Vec3 = [Math.cos(keyA) * 0.9, 0.7 - 0.2 * fin, Math.sin(keyA) * 0.9];

      g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.enable(g.DEPTH_TEST);

      // floor: light pool and shadow (gone once the building takes over)
      g.useProgram(fx.p); g.uniformMatrix4fv(fx.u.uVP, false, vp); g.uniform1f(fx.u.uT, t); g.uniform3f(fx.u.uFig, 0, 0, 0);
      g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false); g.bindVertexArray(fxV);
      g.uniform1f(fx.u.uMode, 1); g.uniform1f(fx.u.uAmt, 1 - built); g.drawElements(g.TRIANGLES, 6, g.UNSIGNED_SHORT, shaftCount * 2);

      g.useProgram(stone.p); g.uniformMatrix4fv(stone.u.uVP, false, vp); g.uniform3fv(stone.u.uEye, eye); g.uniform3fv(stone.u.uKey, key);
      g.uniform1f(stone.u.uFog, wide ? 1 : 1 + 1.1 * smooth(5.3, 6, f));   // a phone stands further back for the building, so the haze starts further out
     
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, texN); g.uniform1i(stone.u.uNormalMap, 0); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, texA); g.uniform1i(stone.u.uAOMap, 1);
      g.activeTexture(g.TEXTURE2); g.bindTexture(g.TEXTURE_2D, texC); g.uniform1i(stone.u.uAlbedoMap, 2);
      const drawStone = (v: { vao: WebGLVertexArrayObject; count: number }, o: StoneOpts) => {
        g.uniformMatrix3fv(stone.u.uRot, false, o.rot); g.uniform3fv(stone.u.uOff, o.off); g.uniform1f(stone.u.uSolid, o.solid); g.uniform1f(stone.u.uInv, o.inv || 0);
        g.uniform1f(stone.u.uCut, o.cut || 0); g.uniform1f(stone.u.uAlpha, o.alpha ?? 1); g.uniform1f(stone.u.uRough, o.rough || 0); g.uniform1f(stone.u.uGlow, o.glow ?? 1); g.uniform1f(stone.u.uRim, o.rim ?? 0.35); g.uniform1f(stone.u.uMason, o.mason || 0); g.uniform1f(stone.u.uDetail, o.detail || 0);
        g.uniform1f(stone.u.uHasMap, o.maps || 0); g.uniform1f(stone.u.uHasAlbedo, o.maps ? albedo : 0); g.uniform3fv(stone.u.uTint, o.tint || [1, 1, 1]); g.uniform1f(stone.u.uYmin, o.y0); g.uniform1f(stone.u.uYmax, o.y1);
        g.bindVertexArray(v.vao);
        if (o.whole && (o.alpha ?? 1) < 0.99) { g.disable(g.BLEND); g.depthMask(true); g.colorMask(false, false, false, false); g.drawElements(g.TRIANGLES, v.count, g.UNSIGNED_INT, 0); g.colorMask(true, true, true, true); g.depthFunc(g.LEQUAL); }
        if ((o.alpha ?? 1) < 0.99) { g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false); } else { g.disable(g.BLEND); g.depthMask(true); }
        g.drawElements(g.TRIANGLES, v.count, g.UNSIGNED_INT, 0); g.depthFunc(g.LESS);
      };

      if (built > 0.001) drawStone(facV, { rot: I3, off: [0, 0, -0.35], solid: built, tint: [0.56, 0.6, 0.7].map((v) => v * (wide ? 1 : 1.5)), rough: 0.85, mason: 1, glow: 0.2, rim: 0.1, y0: min[1] - 1.3, y1: max[1] + 5.2 });
      const dim = (1 - sil * 0.9) * (1 + 0.55 * fin) * (wide ? 1 : 1 + 0.5 * built), blockA = lerp(0.16 * ghost, 0.88, smooth(0, 0.08, carve));
      if (carve > 0.001 && away < 0.985) drawStone(figV, { rot, off, solid: carve, inv: 1, maps, detail: 1, alpha: 1 - away, whole: 1, tint: [dim, dim, dim], rim: 0.35 + sil * 1.4, y0: min[1], y1: max[1] });
      if (carve < 0.999 && blockA > 0.004) drawStone(blockV, { rot, off, solid: Math.min(1, carve * 1.12), inv: 1, cut: 1, alpha: blockA, tint: [0.62, 0.66, 0.76], rough: 1, rim: 0.5, y0: min[1], y1: max[1] + 0.12 });

      // the wireframe: a scan band sweeps the dust figure, and later rides just ahead of the cut, showing the mesh inside the stone
      const scanA = (0.55 + 0.45 * smooth(0.5, 1.0, f)) * (1 - smooth(1.55, 2.0, f)) * gather, cutA = smooth(0.02, 0.1, carve) * (1 - smooth(0.9, 0.99, carve));
      if (scanA + cutA > 0.003) {
        const H = max[1] - min[1], cutY = lerp(min[1], max[1], clamp(1 - (carve * 1.5 - 0.39) / 0.72));
        g.useProgram(wire.p); g.uniformMatrix4fv(wire.u.uVP, false, vp); g.uniformMatrix3fv(wire.u.uRot, false, rot); g.uniform3fv(wire.u.uOff, off);
        g.uniform1f(wire.u.uBand, cutA > 0 ? cutY - 0.12 : min[1] + H * (0.5 + 0.5 * Math.sin(t * 0.55))); g.uniform1f(wire.u.uWidth, cutA > 0 ? 0.22 : 0.3);
        g.uniform1f(wire.u.uAmt, (cutA > 0 ? cutA * 0.55 : scanA * 0.5)); g.uniform1f(wire.u.uBase, cutA > 0 ? 0 : 0.07);
        g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.depthMask(false); g.bindVertexArray(wireV); g.drawElements(g.LINES, wires.length, g.UNSIGNED_INT, 0);
      }

      // the measure: instruments drawn in light around the figure
      if (drawn > 0.002) {
        g.useProgram(line.p); g.uniformMatrix4fv(line.u.uVP, false, vp); g.uniformMatrix3fv(line.u.uRot, false, rot); g.uniform3fv(line.u.uOff, off); g.uniform1f(line.u.uDraw, drawn);
        g.uniform3f(line.u.uCol, 0.34, 0.62, 1.0); g.uniform1f(line.u.uPulse, 1); g.uniform1f(line.u.uScan, reduce ? 0.45 : 0.1 + 0.72 * ((t * 0.22) % 1));
        g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.depthMask(false); g.bindVertexArray(lineV); g.drawArrays(g.LINES, 0, measure.length / 4);
      }

      // the strings arrive once the carving has passed them
      const strung = smooth(3.3, 3.95, f) * (1 - sil * 0.75) * (1 - away);
      if (STR.length && strung > 0.002) {
        g.useProgram(line.p); g.uniformMatrix4fv(line.u.uVP, false, vp); g.uniformMatrix3fv(line.u.uRot, false, rot); g.uniform3fv(line.u.uOff, off); g.uniform1f(line.u.uDraw, strung); g.uniform3f(line.u.uCol, 1.0, 0.77, 0.42); g.uniform1f(line.u.uPulse, 0); g.uniform1f(line.u.uScan, 0);
        g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.depthMask(false); g.bindVertexArray(strV); g.drawArrays(g.LINES, 0, STR.length / 4);
      }

      // the carving: chips fly from the cut
      if (carve > 0.001 && carve < 0.999) {
        g.useProgram(chip.p); g.uniformMatrix4fv(chip.u.uVP, false, vp); g.uniformMatrix3fv(chip.u.uRot, false, rot); g.uniform3fv(chip.u.uOff, off);
        g.uniform3f(chip.u.uSize, (max[0] - min[0]) / 2 + 0.14, 0, (max[2] - min[2]) / 2 + 0.14); g.uniform1f(chip.u.uCarve, carve); g.uniform1f(chip.u.uT, t); g.uniform1f(chip.u.uPx, dpr); g.uniform1f(chip.u.uYmin, min[1]); g.uniform1f(chip.u.uYmax, max[1]);
        g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.depthMask(false); g.bindVertexArray(chipV); g.drawArrays(g.POINTS, 0, CHIPS);
      }

      // shafts of light
      g.useProgram(fx.p); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.depthMask(false); g.bindVertexArray(fxV);
      g.uniform1f(fx.u.uMode, 0); g.uniform1f(fx.u.uAmt, 1 - built * 0.6); g.drawElements(g.TRIANGLES, shaftCount, g.UNSIGNED_SHORT, 0);

      // the dust: first on the figure, then, at the end, on the piece that has not been made yet
      const onNext = f > 5.3, onPlate = !onNext && gal > 0.01, face = rotY(Math.atan2(b.z[0], b.z[2]));   // the plate turns to face the camera
      g.useProgram(dust.p); g.uniformMatrix4fv(dust.u.uVP, false, vp);
      g.uniformMatrix3fv(dust.u.uRot, false, onNext ? I3 : onPlate ? face : rot); g.uniform3fv(dust.u.uOff, onNext ? [BAY, 0, -0.1] : onPlate ? [-b.x[0] * 0.22, 0, -b.x[2] * 0.22] : off); g.uniform3f(dust.u.uCentre, 0, 0.2, 0);
      g.uniform1f(dust.u.uSolid, onNext || onPlate ? 0 : carve); g.uniform1f(dust.u.uInv, 1); g.uniform1f(dust.u.uYmin, min[1]); g.uniform1f(dust.u.uYmax, max[1]);
      g.uniform1f(dust.u.uForm, onNext ? next : onPlate ? gal * plate.k * plate.k * (3 - 2 * plate.k) : gather); g.uniform1f(dust.u.uFade, onNext ? smooth(5.3, 5.6, f) : 1);
      g.uniform2f(dust.u.uHalf, halfW, 4.2); g.uniform3f(dust.u.uPtr, eye[0] + b.x[0] * S.px * dist * 0.5 - b.z[0] * dist, eye[1] + S.py * dist * 0.3 - b.z[1] * dist, S.on);
      g.uniform1f(dust.u.uT, t); g.uniform1f(dust.u.uD, dist); g.uniform1f(dust.u.uPx, dpr * Math.max(1, h / 820));
      const cloud = onNext && dust2VAO ? dust2VAO : onPlate ? plateVAO[plate.shown] : dustVAO;
      g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.depthMask(false); if (onPlate) g.disable(g.DEPTH_TEST); g.bindVertexArray(cloud ? cloud.vao : null); g.drawArrays(g.POINTS, 0, N); g.depthMask(true);
      tags?.place(vp, rot, S.f, w, h);
      raf = requestAnimationFrame(frame);
    }
    build(); raf = requestAnimationFrame(frame);
  } catch (e) {
    dispose();
    if (e instanceof StoryError) { say(e.message); return NOOP; }
    throw e;
  }

  return { running: true, dispose };
}
