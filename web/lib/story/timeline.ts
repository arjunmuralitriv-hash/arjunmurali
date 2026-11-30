/**
 * The camera keys and the mapping from page scroll to story position. Ported unchanged from the prototype.
 *
 * The camera: one key per scene.
 * e: where the camera is, t: what it looks at (both relative to the figure), pan: slides the figure sideways in frame
 * (+ puts it on the right, leaving the left for text), yaw: how the figure is turned, lift: an arc added while travelling to the next key.
 */
import { lerp } from './math';

export interface CameraKey {
  e: readonly [number, number, number];
  t: readonly [number, number, number];
  pan: number;
  yaw: number;
  lift: number;
}

export const FOV = (35 * Math.PI) / 180;

export const KEYS: readonly CameraKey[] = [
  { e: [0.5, 0.5, 3.7], t: [0, 0.42, 0], pan: 0.8, yaw: 0.35, lift: 0.5 },         // 1 the idea: the figure, in dust only
  { e: [-2.4, 0.35, 3.3], t: [0, 0.1, 0], pan: 0.95, yaw: -0.35, lift: 1.0 },     // 2 inside: the dust figure
  { e: [1.5, 2.7, 4.3], t: [0, -0.15, 0], pan: -1.15, yaw: 0.25, lift: 0.4 },     // 3 the measure, seen from above
  { e: [1.7, 1.15, 2.3], t: [0, 1.15, 0], pan: 0.7, yaw: -0.7, lift: 0.3 },       // 4 the carving: the camera rides down with the cut
  { e: [0.5, 0.98, 1.45], t: [0, 0.95, 0], pan: 0.32, yaw: 0.3, lift: 1.6 },      // 5 the finish: close on the carved detail
  { e: [0.9, 0.05, 2.5], t: [0, 0.25, 0], pan: 1.2, yaw: 2.75, lift: 2.4 },       // 6 the gallery: she turns away, a silhouette beside the work
  { e: [0, 1.5, 17.0], t: [0, 1.75, 0], pan: 2.2, yaw: 0, lift: 0 },              // 7 the building
];

/** Story distance per scene when the page has no [data-scene] sections. */
const STEP = () => innerHeight * 1.25;

/**
 * Page mode: when the document has [data-scene] sections, the story follows them instead of the raw scroll distance.
 * Each section gives one anchor (the centre of the section, or of a [data-anchor] child) carrying its scene number; a section marked
 * data-hold gives two (where it starts and stops filling the viewport), so its scene holds however long the section is.
 * The story position is whatever anchor sits at the viewport centre, interpolated linearly between neighbours.
 */
export class Timeline {
  constructor(private readonly sections: readonly HTMLElement[]) {}

  get hasSections(): boolean {
    return this.sections.length > 0;
  }

  anchors(): [number, number][] {
    const out: [number, number][] = [], vh = innerHeight;
    for (const s of this.sections) {
      const phone = innerWidth <= 820;
      const r = (phone ? s : s.querySelector('[data-anchor]') || s).getBoundingClientRect(), n = +(s.dataset.scene ?? 0), top = r.top + scrollY, bot = r.bottom + scrollY;
      // on a phone every section after the hero opens with a clear stage: the scene arrives there and holds until the copy has passed
      if (phone && n > 0) { out.push([top + vh * 0.05, n]); if (bot - vh / 2 > top + vh * 0.05) out.push([bot - vh / 2, n]); }
      else if (s.hasAttribute('data-hold') && r.height > vh) out.push([top + vh / 2, n], [bot - vh / 2, n]);
      else out.push([(top + bot) / 2, n]);
    }
    return out;
  }

  storyAt(): number {
    if (!this.sections.length) return scrollY / STEP();
    const a = this.anchors(), c = scrollY + innerHeight / 2;
    if (c <= a[0][0]) return a[0][1];
    for (let i = 1; i < a.length; i++) if (c <= a[i][0]) return lerp(a[i - 1][1], a[i][1], (c - a[i - 1][0]) / (a[i][0] - a[i - 1][0] || 1));
    return a[a.length - 1][1];
  }

  scrollFor(f: number): number {
    if (!this.sections.length) return f * STEP();
    const a = this.anchors();
    let y = f <= a[0][1] ? a[0][0] : a[a.length - 1][0];
    for (let i = 1; i < a.length; i++) {
      const [y0, f0] = a[i - 1], [y1, f1] = a[i];
      if (f0 === f1 && f === f0) { y = (y0 + y1) / 2; break; }                       // inside a hold: its middle
      if (f > f0 && f <= f1) { y = lerp(y0, y1, (f - f0) / (f1 - f0)); if (f < f1) break; }
    }
    return Math.max(0, y - innerHeight / 2);
  }
}
