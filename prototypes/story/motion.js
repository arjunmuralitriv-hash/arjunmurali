// motion.js — motion for the page layer of the prototype. Plain script; Lenis is the only library and is optional.
// Text settles (soft to sharp, no bounce). Controls are springs (stiffness 300, damping 30, mass 1).
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;          // the page is complete without any of this
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $$ = function (s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); };

  /* ---------- 1. smooth scrolling ---------- */
  var lenis = null, header = d.querySelector('.site-header');
  if (window.Lenis) {
    lenis = window.lenis = new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
    d.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
      var id = a.getAttribute('href'), el = id.length > 1 && d.querySelector(id); if (!el && id !== '#top' && id !== '#') return;
      e.preventDefault(); lenis.scrollTo(el && id !== '#top' ? el : 0, { offset: -(header ? header.offsetHeight + 16 : 0), duration: 1.5 });
      history.replaceState(null, '', id);
    });
  }

  /* ---------- 2. headings: split into words ---------- */
  function split(el) {
    var n = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) {
          var parts = c.textContent.split(/(\s+)/), frag = d.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(d.createTextNode(' ')); return; }
            var w = d.createElement('i'); w.className = 'w'; w.style.setProperty('--i', n++); w.textContent = p; frag.appendChild(w);
          });
          node.replaceChild(frag, c);
        } else if (c.nodeType === 1 && !c.classList.contains('w')) walk(c);
      });
    })(el);
    el.classList.add('split'); el.removeAttribute('data-reveal'); el._words = n;
  }
  var heads = $$('.display, .contact__aside h3'); heads.forEach(split);

  /* ---------- 3. text blocks, rows and fields: staggered rise ---------- */
  var blocks = $$('.chapter, .approach__body, .contact__intro .body, .contact__intro .btn, .argument li, .steps li, .stack li, .work__row, .section__head .label, .contact__aside > .label, .contact__aside > p, .field, .form__foot, .site-footer__in > *, .hero__foot-in > *')
    .filter(function (el) { return !el.closest('[data-reveal]'); });
  blocks.forEach(function (el) {
    var sibs = Array.prototype.filter.call(el.parentNode.children, function (s) { return blocks.indexOf(s) > -1; });
    el.style.setProperty('--i', Math.min(sibs.indexOf(el), 8)); el.setAttribute('data-m', '');
  });

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return; var el = en.target; io.unobserve(el); el.classList.add('m-in');
      if (el.classList.contains('split')) setTimeout(function () { el.classList.add('m-done'); }, el._words * 60 + 1400);
      else setTimeout(function () { el.removeAttribute('data-m'); el.classList.remove('m-in'); el.style.removeProperty('--i'); }, 1900);   // hand the element back to its own transitions
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  heads.concat(blocks).forEach(function (el) { io.observe(el); });

  /* ---------- 4. springs: magnetic controls and the pointer ring ---------- */
  var K = 300, C = 30, springs = [], running = false;
  function spring(el, pull) { var s = { el: el, pull: pull, x: 0, y: 0, s: 1, vx: 0, vy: 0, vs: 0, tx: 0, ty: 0, ts: 1, live: false }; el.classList.add('mag');
    el.addEventListener('pointermove', function (e) { var r = el.getBoundingClientRect(); s.tx = (e.clientX - (r.left + r.width / 2)) * pull; s.ty = (e.clientY - (r.top + r.height / 2)) * pull; s.ts = e.buttons ? 0.96 : 1.04; wake(s); });
    el.addEventListener('pointerdown', function () { s.ts = 0.95; wake(s); });
    el.addEventListener('pointerup', function () { s.ts = 1.04; wake(s); });
    el.addEventListener('pointerleave', function () { s.tx = s.ty = 0; s.ts = 1; wake(s); });
    return s; }
  function wake(s) { if (!s.live) { s.live = true; springs.push(s); } if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(tick); } }

  var ring = null, cur = { x: 0, y: 0, s: 1, vx: 0, vy: 0, vs: 0, tx: 0, ty: 0, ts: 1, seen: false };
  if (fine) {
    $$('.btn').forEach(function (b) { spring(b, 0.22); });
    $$('.nav__link, .wordmark').forEach(function (a) { spring(a, 0.16); });
    ring = d.createElement('div'); ring.className = 'cursor'; ring.setAttribute('aria-hidden', 'true'); d.body.appendChild(ring);
    addEventListener('pointermove', function (e) { cur.tx = e.clientX; cur.ty = e.clientY; if (!cur.seen) { cur.seen = true; cur.x = cur.tx; cur.y = cur.ty; ring.classList.add('is-on'); }
      var over = !!(e.target.closest && e.target.closest('a, button, input, select, textarea, .work__row, .capability')); ring.classList.toggle('is-over', over); cur.ts = over ? 1.7 : 1; });
    root.addEventListener('pointerleave', function () { ring.classList.remove('is-on'); cur.seen = false; });
  }

  /* ---------- 5. the hero headline drifts apart as the page moves, and the header steps aside ---------- */
  var lines = $$('.hero__title > span'), lastY = scrollY, menuBtn = d.querySelector('.menu-btn');
  function onScroll() {
    var y = scrollY, vh = innerHeight;
    if (innerWidth > 820 && lines.length === 2 && y < vh * 1.3) { lines[0].style.transform = 'translate3d(' + (-y * 0.11).toFixed(1) + 'px,0,0)'; lines[1].style.transform = 'translate3d(' + (y * 0.11).toFixed(1) + 'px,0,0)'; }
    if (header) { var open = menuBtn && menuBtn.getAttribute('aria-expanded') === 'true';
      if (y > lastY + 4 && y > vh * 0.8 && !open && !header.contains(d.activeElement)) header.classList.add('is-away'); else if (y < lastY - 4 || y < vh * 0.8) header.classList.remove('is-away'); }
    lastY = y;
  }
  addEventListener('scroll', onScroll, { passive: true });
  if (header) header.addEventListener('focusin', function () { header.classList.remove('is-away'); });

  /* ---------- one frame loop for Lenis and the pointer ring; the control springs sleep when they come to rest ---------- */
  var lastT = performance.now();
  function step(o, dt) { var keys = [['x', 'vx', 'tx'], ['y', 'vy', 'ty'], ['s', 'vs', 'ts']], moving = false;
    keys.forEach(function (k) { var a = K * (o[k[2]] - o[k[0]]) - C * o[k[1]]; o[k[1]] += a * dt; o[k[0]] += o[k[1]] * dt; if (Math.abs(o[k[1]]) > 0.02 || Math.abs(o[k[2]] - o[k[0]]) > 0.02) moving = true; });
    return moving; }
  function tick(now) { var dt = Math.min(0.032, (now - lastT) / 1000); lastT = now;
    springs = springs.filter(function (s) { var m = step(s, dt); s.el.style.transform = 'translate3d(' + s.x.toFixed(2) + 'px,' + s.y.toFixed(2) + 'px,0) scale(' + s.s.toFixed(4) + ')';
      if (!m && s.tx === 0 && s.ty === 0 && s.ts === 1) { s.el.style.transform = ''; s.live = false; return false; } return true; });
    if (springs.length) requestAnimationFrame(tick); else running = false; }
  function loop(now) { if (lenis) lenis.raf(now);
    if (ring && cur.seen) { var dt = Math.min(0.032, (now - (loop.t || now)) / 1000); step(cur, dt); ring.style.transform = 'translate3d(' + cur.x.toFixed(1) + 'px,' + cur.y.toFixed(1) + 'px,0) scale(' + cur.s.toFixed(3) + ')'; }
    loop.t = now; requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
})();
