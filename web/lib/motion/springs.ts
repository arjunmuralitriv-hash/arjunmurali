/**
 * Springs for the page layer: magnetic controls and the pointer ring. Ported from the prototype's motion.js.
 * Controls are springs (stiffness 300, damping 30, mass 1) that lean toward the pointer and overshoot slightly on the way back.
 */

const K = 300, C = 30;

interface SpringState {
  x: number; y: number; s: number;
  vx: number; vy: number; vs: number;
  tx: number; ty: number; ts: number;
}

interface Control extends SpringState {
  el: HTMLElement;
  live: boolean;
  off: () => void;
}

function step(o: SpringState, dt: number): boolean {
  let moving = false;
  const keys = [['x', 'vx', 'tx'], ['y', 'vy', 'ty'], ['s', 'vs', 'ts']] as const;
  for (const [p, v, t] of keys) {
    const a = K * (o[t] - o[p]) - C * o[v];
    o[v] += a * dt; o[p] += o[v] * dt;
    if (Math.abs(o[v]) > 0.02 || Math.abs(o[t] - o[p]) > 0.02) moving = true;
  }
  return moving;
}

/** Magnetic controls. Each control's spring sleeps when it comes to rest. */
export class Springs {
  private bound = new WeakMap<HTMLElement, Control>();
  private all = new Set<Control>();
  private live: Control[] = [];
  private running = false;
  private lastT = 0;
  private raf = 0;

  bind(el: HTMLElement, pull: number): void {
    if (this.bound.has(el)) return;
    const s: Control = { el, x: 0, y: 0, s: 1, vx: 0, vy: 0, vs: 0, tx: 0, ty: 0, ts: 1, live: false, off: () => {} };
    el.classList.add('mag');
    const move = (e: PointerEvent) => { const r = el.getBoundingClientRect(); s.tx = (e.clientX - (r.left + r.width / 2)) * pull; s.ty = (e.clientY - (r.top + r.height / 2)) * pull; s.ts = e.buttons ? 0.96 : 1.04; this.wake(s); };
    const down = () => { s.ts = 0.95; this.wake(s); };
    const up = () => { s.ts = 1.04; this.wake(s); };
    const leave = () => { s.tx = s.ty = 0; s.ts = 1; this.wake(s); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointerleave', leave);
    s.off = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); el.removeEventListener('pointerleave', leave);
      el.classList.remove('mag'); el.style.transform = '';
    };
    this.bound.set(el, s); this.all.add(s);
  }

  /** Drop controls whose element has left the document. */
  prune(): void {
    for (const s of this.all) if (!s.el.isConnected) { s.off(); this.all.delete(s); this.bound.delete(s.el); s.live = false; }
    this.live = this.live.filter((s) => s.el.isConnected);
  }

  private wake(s: Control) {
    if (!s.live) { s.live = true; this.live.push(s); }
    if (!this.running) { this.running = true; this.lastT = performance.now(); this.raf = requestAnimationFrame(this.tick); }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.032, (now - this.lastT) / 1000); this.lastT = now;
    this.live = this.live.filter((s) => {
      const m = step(s, dt);
      s.el.style.transform = 'translate3d(' + s.x.toFixed(2) + 'px,' + s.y.toFixed(2) + 'px,0) scale(' + s.s.toFixed(4) + ')';
      if (!m && s.tx === 0 && s.ty === 0 && s.ts === 1) { s.el.style.transform = ''; s.live = false; return false; }
      return true;
    });
    if (this.live.length) this.raf = requestAnimationFrame(this.tick); else this.running = false;
  };

  dispose(): void {
    cancelAnimationFrame(this.raf); this.running = false;
    for (const s of this.all) s.off();
    this.all.clear(); this.live = []; this.bound = new WeakMap();
  }
}

/** A small ring that follows the pointer and opens over anything you can press. */
export class PointerRing {
  readonly el: HTMLDivElement;
  private cur: SpringState & { seen: boolean } = { x: 0, y: 0, s: 1, vx: 0, vy: 0, vs: 0, tx: 0, ty: 0, ts: 1, seen: false };
  private t = 0;
  private readonly onMove: (e: PointerEvent) => void;
  private readonly onLeave: () => void;

  constructor() {
    this.el = document.createElement('div'); this.el.className = 'cursor'; this.el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.el);
    const cur = this.cur, ring = this.el;
    this.onMove = (e) => {
      cur.tx = e.clientX; cur.ty = e.clientY;
      if (!cur.seen) { cur.seen = true; cur.x = cur.tx; cur.y = cur.ty; ring.classList.add('is-on'); }
      const target = e.target instanceof Element ? e.target : null;
      const over = !!target?.closest('a, button, input, select, textarea, .work__row, .capability');
      ring.classList.toggle('is-over', over); cur.ts = over ? 1.7 : 1;
    };
    this.onLeave = () => { ring.classList.remove('is-on'); cur.seen = false; };
    addEventListener('pointermove', this.onMove);
    document.documentElement.addEventListener('pointerleave', this.onLeave);
  }

  /** Advance one frame (called from the shared frame loop). */
  frame(now: number): void {
    if (this.cur.seen) {
      const dt = Math.min(0.032, (now - (this.t || now)) / 1000);
      step(this.cur, dt);
      this.el.style.transform = 'translate3d(' + this.cur.x.toFixed(1) + 'px,' + this.cur.y.toFixed(1) + 'px,0) scale(' + this.cur.s.toFixed(3) + ')';
    }
    this.t = now;
  }

  dispose(): void {
    removeEventListener('pointermove', this.onMove);
    document.documentElement.removeEventListener('pointerleave', this.onLeave);
    this.el.remove();
  }
}
