/**
 * Text motion, ported from the prototype's motion.js:
 *  - headings are split into words that settle from soft to sharp, one after another;
 *  - text blocks, rows and fields rise in with a small stagger.
 * Safe to run repeatedly (route changes, React strict mode): an element is prepared once and observed until it has been revealed.
 */

const HEADS = '.display, .contact__aside h3';
const BLOCKS = '.chapter, .approach__body, .contact__intro .body, .contact__intro .btn, .argument li, .steps li, .stack li, .work__row, .section__head .label, .contact__aside > .label, .contact__aside > p, .field, .form__foot, .site-footer__in > *, .hero__foot-in > *, .cs-built li, .cs-figure, .cs-stack, .cs-method, .cs-cta';

/** Elements already revealed in this document; they are never hidden again. */
const revealed = new WeakSet<Element>();
const wordCount = new WeakMap<Element, number>();

function split(el: HTMLElement): void {
  let n = 0;
  const walk = (node: Node) => {
    Array.from(node.childNodes).forEach((c) => {
      if (c.nodeType === Node.TEXT_NODE) {
        const parts = (c.textContent || '').split(/(\s+)/), frag = document.createDocumentFragment();
        parts.forEach((p) => {
          if (!p) return;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('i'); w.className = 'w'; w.style.setProperty('--i', String(n++)); w.textContent = p; frag.appendChild(w);
        });
        node.replaceChild(frag, c);
      } else if (c instanceof HTMLElement && !c.classList.contains('w')) walk(c);
    });
  };
  walk(el);
  el.classList.add('split'); el.removeAttribute('data-reveal'); wordCount.set(el, n);
}

/** Prepare and observe every heading and block in the document. Returns a cleanup that stops observing. */
export function startTextMotion(): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const heads = Array.from(document.querySelectorAll<HTMLElement>(HEADS)).filter((el) => !revealed.has(el));
  heads.forEach((el) => { if (!el.classList.contains('split')) split(el); });

  const candidates = Array.from(document.querySelectorAll<HTMLElement>(BLOCKS)).filter((el) => !el.closest('[data-reveal]') && !revealed.has(el));
  candidates.forEach((el) => {
    const parent = el.parentNode;
    const sibs = parent ? Array.from(parent.children).filter((s) => candidates.includes(s as HTMLElement)) : [el];
    el.style.setProperty('--i', String(Math.min(sibs.indexOf(el), 8))); el.setAttribute('data-m', '');
  });

  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target as HTMLElement; io.unobserve(el); el.classList.add('m-in'); revealed.add(el);
      if (el.classList.contains('split')) timers.push(setTimeout(() => el.classList.add('m-done'), (wordCount.get(el) || 0) * 60 + 1400));
      else timers.push(setTimeout(() => { el.removeAttribute('data-m'); el.classList.remove('m-in'); el.style.removeProperty('--i'); }, 1900));   // hand the element back to its own transitions
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  heads.concat(candidates).forEach((el) => io.observe(el));

  return () => {
    io.disconnect();
    // finish any hand-back that was pending, so nothing is left half-way
    timers.forEach(clearTimeout);
    document.querySelectorAll<HTMLElement>('.split.m-in').forEach((el) => el.classList.add('m-done'));
    document.querySelectorAll<HTMLElement>('[data-m].m-in').forEach((el) => { el.removeAttribute('data-m'); el.classList.remove('m-in'); el.style.removeProperty('--i'); });
  };
}
