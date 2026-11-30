'use client';

/**
 * The page-layer motion, ported from the prototype's motion.js. Mounted once in the root layout.
 * Off entirely under prefers-reduced-motion: the page is complete without any of it.
 *  - Lenis smooth scrolling, and in-page anchor links scrolled through it.
 *  - Headings split into words and text blocks that rise in (re-run on every route change).
 *  - Magnetic controls and a pointer ring on fine pointers.
 *  - The hero headline drifts apart as the page moves; the header steps aside going down.
 */
import Lenis from 'lenis';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { setLenis } from '@/lib/motion/lenis-instance';
import { PointerRing, Springs } from '@/lib/motion/springs';
import { startTextMotion } from '@/lib/motion/text';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

export function MotionRoot() {
  const pathname = usePathname();
  const springs = useRef<Springs | null>(null);

  /* ---------- once per document: smooth scrolling, the ring, the header, one frame loop ---------- */
  useEffect(() => {
    if (reducedMotion()) return;
    const header = document.querySelector<HTMLElement>('.site-header');
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
    setLenis(lenis);

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (!a) return;
      const id = a.getAttribute('href') || '', el = id.length > 1 ? document.querySelector<HTMLElement>(id) : null;
      if (!el && id !== '#top' && id !== '#') return;
      e.preventDefault();
      lenis.scrollTo(el && id !== '#top' ? el : 0, { offset: -(header ? header.offsetHeight + 16 : 0), duration: 1.5 });
      history.replaceState(history.state, '', id);
    };
    document.addEventListener('click', onClick);

    springs.current = new Springs();
    const ring = finePointer() ? new PointerRing() : null;

    let lastY = scrollY;
    const onScroll = () => {
      const y = scrollY, vh = innerHeight;
      if (header) {
        const open = document.querySelector('.menu-btn')?.getAttribute('aria-expanded') === 'true';
        if (y > lastY + 4 && y > vh * 0.8 && !open && !header.contains(document.activeElement)) header.classList.add('is-away');
        else if (y < lastY - 4 || y < vh * 0.8) header.classList.remove('is-away');
      }
      lastY = y;
    };
    const onFocusIn = () => header?.classList.remove('is-away');
    addEventListener('scroll', onScroll, { passive: true });
    header?.addEventListener('focusin', onFocusIn);

    let raf = 0;
    const loop = (now: number) => { lenis.raf(now); ring?.frame(now); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('click', onClick);
      removeEventListener('scroll', onScroll);
      header?.removeEventListener('focusin', onFocusIn);
      header?.classList.remove('is-away');
      ring?.dispose();
      springs.current?.dispose(); springs.current = null;
      setLenis(null);
      lenis.destroy();
    };
  }, []);

  /* ---------- per page: text motion, magnetic controls, the hero drift ---------- */
  useEffect(() => {
    if (reducedMotion()) return;
    const stopText = startTextMotion();
    const s = springs.current;
    if (s && finePointer()) {
      s.prune();
      document.querySelectorAll<HTMLElement>('.btn').forEach((b) => s.bind(b, 0.22));
      document.querySelectorAll<HTMLElement>('.nav__link, .wordmark').forEach((a) => s.bind(a, 0.16));
    }
    const lines = Array.from(document.querySelectorAll<HTMLElement>('.hero__title > span'));
    const drift = () => {
      const y = scrollY, vh = innerHeight;
      if (innerWidth > 820 && lines.length === 2 && y < vh * 1.3) {
        lines[0].style.transform = 'translate3d(' + (-y * 0.11).toFixed(1) + 'px,0,0)';
        lines[1].style.transform = 'translate3d(' + (y * 0.11).toFixed(1) + 'px,0,0)';
      }
    };
    if (lines.length) addEventListener('scroll', drift, { passive: true });
    return () => {
      stopText();
      removeEventListener('scroll', drift);
    };
  }, [pathname]);

  return null;
}
