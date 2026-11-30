'use client';

/**
 * [data-reveal] elements fade up once they come within 94% of the viewport height: a plain geometry check, then detach.
 * Ported from the prototype pages' inline script. With `stagger`, siblings without their own --d step in 60ms apart (case studies).
 * Mount one per page; it covers the whole document, the shared footer included.
 */
import { useEffect } from 'react';

export function Reveals({ stagger = false }: { stagger?: boolean }) {
  useEffect(() => {
    let items = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)'));
    if (stagger) {
      items.forEach((el) => {
        if (el.style.getPropertyValue('--d')) return;
        const sibs = el.parentElement ? Array.from(el.parentElement.children).filter((s) => s.hasAttribute('data-reveal')) : [el];
        el.style.setProperty('--d', (Math.min(sibs.indexOf(el), 6) * 0.06).toFixed(2) + 's');
      });
    }
    let ticking = false, raf = 0;
    const reveal = () => {
      ticking = false;
      const limit = innerHeight * 0.94;
      items = items.filter((el) => {
        if (el.getBoundingClientRect().top < limit) { el.classList.add('is-in'); return false; }
        return true;
      });
      if (!items.length) detach();
    };
    const queue = () => { if (!ticking) { ticking = true; raf = requestAnimationFrame(reveal); } };
    const detach = () => { removeEventListener('scroll', queue); removeEventListener('resize', queue); };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    reveal();
    const late = setTimeout(reveal, 300);
    return () => { detach(); cancelAnimationFrame(raf); clearTimeout(late); };
  }, [stagger]);
  return null;
}
