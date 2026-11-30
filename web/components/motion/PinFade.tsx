'use client';

/**
 * Pinned copy fades in once its section is well into view and fades out as it leaves, so the figure can cross the
 * screen between sections without running behind the text (opacity only). Desktop widths only. Home page.
 */
import { useEffect } from 'react';

export function PinFade() {
  useEffect(() => {
    const pins = Array.from(document.querySelectorAll<HTMLElement>('.pin'));
    const fade = () => {
      const vh = innerHeight, desktop = innerWidth > 820;
      pins.forEach((p) => {
        const r = p.getBoundingClientRect();
        let o = 1;
        if (desktop) o = Math.max(0, Math.min(1, (0.45 * vh - r.top) / (0.35 * vh), (r.bottom - 0.55 * vh) / (0.35 * vh)));
        const inner = p.firstElementChild as HTMLElement | null;
        if (inner) inner.style.opacity = o.toFixed(3);
      });
    };
    fade();
    addEventListener('scroll', fade, { passive: true });
    addEventListener('resize', fade);
    return () => {
      removeEventListener('scroll', fade);
      removeEventListener('resize', fade);
      pins.forEach((p) => (p.firstElementChild as HTMLElement | null)?.style.removeProperty('opacity'));
    };
  }, []);
  return null;
}
