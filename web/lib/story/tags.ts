/** Small DOM labels pinned to points on the figure, shown during a range of the story. Styles live in app/styles/story.css (.tags, .tag). */
import { smooth, type Mat3 } from './math';

/** [point on the figure, first scene, last scene, label, value, side, fixed in the world rather than turning with the figure] */
export type TagDef = readonly [readonly [number, number, number], number, number, string, string, 'l' | 'r', 1?];

interface Tag {
  p: readonly [number, number, number];
  f0: number;
  f1: number;
  el: HTMLDivElement;
  side: 'l' | 'r';
  world?: 1;
}

export class Tags {
  private readonly box: HTMLDivElement;
  private readonly tags: Tag[] = [];

  constructor(after: Element, defs: readonly TagDef[]) {
    this.box = document.createElement('div');
    this.box.className = 'tags';
    this.box.setAttribute('aria-hidden', 'true');
    after.after(this.box);
    for (const [p, f0, f1, k, v, side, world] of defs) {
      const el = document.createElement('div');
      el.className = 'tag' + (side === 'l' ? ' tag--l' : '');
      const text = document.createElement('div'), key = document.createElement('span'), val = document.createElement('b');
      key.textContent = k; val.textContent = v; text.append(key, val);
      el.append(document.createElement('i'), document.createElement('u'), text);
      this.box.append(el);
      this.tags.push({ p, f0, f1, el, side, world });
    }
  }

  /** Project each tag's point with the current view-projection and fade it by the story position f. */
  place(vp: ArrayLike<number>, rot: Mat3, f: number, w: number, h: number): void {
    for (const g of this.tags) {
      const o = smooth(g.f0, g.f0 + 0.18, f) * (1 - smooth(g.f1 - 0.18, g.f1, f));
      if (o < 0.01) { if (g.el.style.opacity !== '0') g.el.style.opacity = '0'; continue; }
      const [x, y, z] = g.p, wx = g.world ? x : rot[0] * x + rot[6] * z, wz = g.world ? z - 0.1 : rot[2] * x + rot[8] * z;
      const cx = vp[0] * wx + vp[4] * y + vp[8] * wz + vp[12], cy = vp[1] * wx + vp[5] * y + vp[9] * wz + vp[13], cw = vp[3] * wx + vp[7] * y + vp[11] * wz + vp[15];
      if (cw < 0.1) { g.el.style.opacity = '0'; continue; }
      const sx = (cx / cw * 0.5 + 0.5) * w, sy = (0.5 - cy / cw * 0.5) * h;
      g.el.style.opacity = o.toFixed(3);
      g.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(${g.side === 'l' ? 'calc(-100% + 3px)' : '-3px'},-50%)`;
    }
  }

  remove(): void {
    this.box.remove();
  }
}
