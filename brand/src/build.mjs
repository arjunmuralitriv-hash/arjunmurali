// Builds every file in brand/ from the geometry in marks.mjs.
//   node brand/src/build.mjs
// Needs sharp, borrowed from web/node_modules. If brand/src/fonts/ShipporiMincho-Medium.ttf
// exists, the name is converted to outlines and the outlined lockups are written;
// otherwise the lockups are written with live text (*.text.svg).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { A, stonePath, digitField, mark32, mark16, yCounter } from './marks.mjs';
import { loadFont, textPath } from './ttf.mjs';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(SRC, '..');
const ROOT = path.resolve(OUT, '..');
const sharp = createRequire(path.join(ROOT, 'web', 'package.json'))('sharp');
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(OUT, p)), { recursive: true }); fs.writeFileSync(path.join(OUT, p), s); };
const f = n => +n.toFixed(2);

const C = { text: '#E9EEF8', ink: '#060A14', accent: '#FFC56B', void: '#03050A', soft: '#B4C3E0', muted: '#8C9AB5' };

// ---- fonts -------------------------------------------------------------------
const SHIPPORI = path.join(SRC, 'fonts', 'ShipporiMincho-Medium.ttf');
const STANDIN = 'C:/Windows/Fonts/yumin.ttf';          // Yu Mincho, only for the provisional og-image.png
const GEIST = path.join(ROOT, 'web/node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf');
const nameFont = fs.existsSync(SHIPPORI) ? { font: loadFont(SHIPPORI), label: 'Shippori Mincho Medium' }
  : fs.existsSync(STANDIN) ? { font: loadFont(STANDIN), label: 'Yu Mincho (stand-in)', standin: true } : null;
const outlined = nameFont && !nameFont.standin;
const geist = fs.existsSync(GEIST) ? loadFont(GEIST) : null;

// ---- marks ---------------------------------------------------------------------
const field = digitField();
const markInner = `<path d="${stonePath}"/><path fill-rule="evenodd" d="${field.d}${field.sd}"/>`;
const m32Inner = `<path d="${mark32.L}"/><path d="${mark32.R}"/>`;
const m16Inner = `<path d="${mark16.L}"/><path d="${mark16.R}"/>`;
const svg = (vb, inner, { fill = 'currentColor', title, extra = '' } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" fill="${fill}"${title ? ` role="img" aria-label="${title}"` : ''}${extra}>${title ? `<title>${title}</title>` : ''}${inner}</svg>\n`;
// The mark keeps its 100-unit drawing box so it aligns on a grid; ink is 13..~84 wide, 6.5..92 tall.
const MARK_VB = '0 0 100 100';

w('mark.svg', svg(MARK_VB, markInner, { title: 'Arjun Murali' }));
// Optical sizes of the same mark, drawn on the pixel grid they are used at.
w('mark-32.svg', svg('0 0 32 32', m32Inner, { title: 'Arjun Murali' }));
w('mark-16.svg', svg('0 0 16 16', m16Inner, { title: 'Arjun Murali' }));

// ---- lockups -----------------------------------------------------------------------
// Horizontal: the name's caps run from the apex of the counter to the foot of the crossbar.
const capH = A.barBot - yCounter;                     // ~35.1, 41% of the A's height
const X = A.leg;                                       // clear-space unit: the leg width (16)
const nameX = f(field.maxX + 1.6 * X);                 // gap from the last digit
const NAME = 'Arjun Murali';
const EST_CAP = 0.74, EST_WIDTH = 7.0;   // generous: the live-text viewBox must not clip                // Shippori Mincho estimates for live text

function nameBlock(cap, x, baseline, anchor = 'start') {
  if (outlined) {
    const F = nameFont.font, H = F.glyphBox(F.gid(72));
    const size = cap * F.upm / (H.yMax - H.yMin);
    const probe = textPath(F, NAME, size, 0, 0, { tracking: -0.01 });
    const x0 = anchor === 'middle' ? x - probe.width / 2 : x;
    const t = textPath(F, NAME, size, x0, baseline + H.yMin * size / F.upm, { tracking: -0.01 });
    return { el: `<path d="${t.d}"/>`, width: t.width, size };
  }
  const size = cap / EST_CAP;
  return { el: `<text x="${f(x)}" y="${f(baseline)}" font-family="'Shippori Mincho', 'Yu Mincho', 'Hiragino Mincho ProN', serif" font-weight="500" font-size="${f(size)}" letter-spacing="${f(-0.01 * size)}"${anchor === 'middle' ? ' text-anchor="middle"' : ''}>${NAME}</text>`, width: EST_WIDTH * size, size };
}

const H1 = nameBlock(capH, nameX, A.barBot);
const hW = Math.ceil(nameX + H1.width + 2), hTop = A.top, hBot = Math.max(A.base, A.barBot + 0.28 * H1.size);
const horizVB = `${A.footL} ${hTop} ${f(hW - A.footL)} ${f(hBot - hTop)}`;
const horizInner = `<g>${markInner}</g>${H1.el}`;

const sCap = 0.27 * (A.base - A.top), sBase = A.base + 1.2 * X + sCap;
const S1 = nameBlock(sCap, 50, sBase, 'middle');
const sHalf = Math.max(S1.width / 2 + 2, 50 - A.footL);
const stackVB = `${f(50 - sHalf)} ${A.top} ${f(2 * sHalf)} ${f(sBase + 0.3 * S1.size - A.top)}`;
const stackInner = `<g>${markInner}</g>${S1.el}`;

const lockName = outlined ? '' : '.text';
w(`lockup-horizontal${lockName}.svg`, svg(horizVB, horizInner, { title: 'Arjun Murali' }));
w(`lockup-stacked${lockName}.svg`, svg(stackVB, stackInner, { title: 'Arjun Murali' }));

// ---- colour versions -------------------------------------------------------------------
for (const [k, c] of [['on-dark', C.text], ['on-light', C.ink], ['accent', C.accent]]) {
  w(`color/mark-${k}.svg`, svg(MARK_VB, markInner, { fill: c, title: 'Arjun Murali' }));
  w(`color/mark-32-${k}.svg`, svg('0 0 32 32', m32Inner, { fill: c, title: 'Arjun Murali' }));
  w(`color/mark-16-${k}.svg`, svg('0 0 16 16', m16Inner, { fill: c, title: 'Arjun Murali' }));
  w(`color/lockup-horizontal${lockName}-${k}.svg`, svg(horizVB, horizInner, { fill: c, title: 'Arjun Murali' }));
}

// ---- favicons -----------------------------------------------------------------------------
// favicon.svg is the 16-px optical size; it follows the browser's light or dark scheme.
w('favicon/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><style>path{fill:${C.ink}}@media (prefers-color-scheme:dark){path{fill:${C.text}}}</style>${m16Inner}</svg>\n`);
// PNG favicons sit on an ink tile so they read on light and dark browser chrome.
const tile = (px, vb, inner, radius) => `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${vb} ${vb}"><rect width="${vb}" height="${vb}" rx="${radius}" fill="${C.ink}"/><g fill="${C.text}">${inner}</g></svg>`;
const toSize = async (svgStr, px) => sharp(Buffer.from(svgStr), { density: 72 * 8 }).resize(px, px).png({ compressionLevel: 9 }).toBuffer();
const icoPngs = [];
for (const [px, vb, inner] of [[16, 16, m16Inner], [32, 32, m32Inner], [48, 32, m32Inner]]) {
  const b = await toSize(tile(px, vb, inner, vb * 0.12), px); w(`favicon/favicon-${px}.png`, b); icoPngs.push([px, b]);
}
// apple-touch and the 512 icon are large enough for the primary mark: full-bleed ink, even padding.
const onInk = (px, box) => { const s = box / 100, ox = (px - (A.footL + field.maxX) * s) / 2, oy = (px - (A.top + A.base) * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><rect width="${px}" height="${px}" fill="${C.ink}"/><g transform="translate(${f(ox)} ${f(oy)}) scale(${s})" fill="${C.text}">${markInner}</g></svg>`; };
w('favicon/apple-touch-icon.png', await toSize(onInk(180, 150), 180));
w('favicon/icon-512.png', await toSize(onInk(512, 420), 512));
// .ico holding the 16, 32 and 48 PNGs (PNG-in-ICO, supported by every current browser)
{
  const head = Buffer.alloc(6 + 16 * icoPngs.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(icoPngs.length, 4);
  let off = head.length;
  icoPngs.forEach(([px, b], i) => { const o = 6 + 16 * i; head[o] = px; head[o + 1] = px; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
  w('favicon/favicon.ico', Buffer.concat([head, ...icoPngs.map(p => p[1])]));
}

// ---- og image ----------------------------------------------------------------------------
{
  const W = 1200, H = 630, mS = 2.0;
  const mx = 96 - A.footL * mS, my = 300 - 49.25 * mS;
  let name = '', tag = '';
  if (nameFont) {
    const F = nameFont.font, Hb = F.glyphBox(F.gid(72)), cap = capH * mS, size = cap * F.upm / (Hb.yMax - Hb.yMin);
    const base = my + A.barBot * mS;
    name = `<path fill="${C.text}" d="${textPath(F, NAME, size, mx + nameX * mS, base + Hb.yMin * size / F.upm, { tracking: -0.01 }).d}"/>`;
  }
  if (geist) tag = `<path fill="${C.accent}" d="${textPath(geist, 'MADE TO MEASURE. BUILT TO LAST.', 15, 96, 534, { tracking: 0.24 }).d}"/>`;
  const og = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="720" cy="756" r="1" gradientTransform="translate(720 756) scale(1440 756) translate(-720 -756)"><stop offset="0" stop-color="#12348A"/><stop offset=".3" stop-color="#0B1F4D"/><stop offset=".68" stop-color="${C.ink}"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${C.ink}"/><rect width="${W}" height="${H}" fill="url(#g)"/>
<g transform="translate(${f(mx)} ${f(my)}) scale(${mS})" fill="${C.text}">${markInner}</g>
${name}
<rect x="96" y="${534 - 15 - 34}" width="40" height="1" fill="${C.text}" opacity=".24"/>
${tag}
</svg>\n`;
  w('og/og-image.svg', og);
  w('og/og-image.png', await sharp(Buffer.from(og), { density: 144 }).resize(W, H).png({ compressionLevel: 9 }).toBuffer());
}

// ---- images for review -------------------------------------------------------------------
// preview-mark-large.png: the primary mark about 1280 px on ink.
w('preview-mark-large.png', await toSize(onInk(1280, 1100), 1280));
// preview-sizes.png: the drawing used at each size, at true size, then 32 and 16 enlarged 8x.
{
  const pick = px => px >= 64 ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VB}" fill="${C.text}">${markInner}</svg>`
    : px >= 32 ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="${C.text}">${m32Inner}</svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="${C.text}">${m16Inner}</svg>`;
  const at = px => toSize(pick(px), px);
  const parts = []; let x = 48; const base = 40 + 256;
  for (const px of [128, 64, 48, 32, 16]) { parts.push({ input: await at(px), left: x, top: base - px }); x += px + 40; }
  for (const px of [32, 16]) { const b = await sharp(await at(px)).resize(px * 8, px * 8, { kernel: 'nearest' }).png().toBuffer(); parts.push({ input: b, left: x, top: base - px * 8 }); x += px * 8 + 40; }
  const Wd = x + 8, Hd = base + 50;
  const labels = [];
  const lab = (t, lx) => labels.push(`<text x="${lx}" y="${Hd - 18}" font-family="Consolas, monospace" font-size="12" letter-spacing="1.5" fill="${C.muted}">${t}</text>`);
  let lx = 48; for (const px of [128, 64, 48, 32, 16]) { lab(`${px}`, lx); lx += px + 40; } lab('32 × 8', lx); lx += 296; lab('16 × 8', lx);
  const bg = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Wd}" height="${Hd}"><rect width="${Wd}" height="${Hd}" fill="${C.ink}"/>${labels.join('')}</svg>`)).png().toBuffer();
  w('preview-sizes.png', await sharp(bg).composite(parts).png({ compressionLevel: 9 }).toBuffer());
}

// ---- preview.html ---------------------------------------------------------------------------
{
  const VB = { m: MARK_VB, m32: '0 0 32 32', m16: '0 0 16 16' };
  const opt = px => px >= 64 ? 'm' : px >= 32 ? 'm32' : 'm16';
  const mk = (px, id = opt(px)) => `<svg viewBox="${VB[id]}" width="${px}" height="${px}" fill="currentColor" aria-hidden="true"><use href="#${id}"/></svg>`;
  const lockH = h => `<svg viewBox="${horizVB}" height="${h}" fill="currentColor" aria-hidden="true" class="lock"><use href="#lh"/></svg>`;
  const lockS = h => `<svg viewBox="${stackVB}" height="${h}" fill="currentColor" aria-hidden="true" class="lock"><use href="#ls"/></svg>`;
  const grounds = [['dark', 'On dark · #E9EEF8 on ink'], ['light', 'On light · ink #060A14'], ['accent', 'Accent · #FFC56B on ink']];
  const cell = (g, label, body) => `<div class="g g--${g}"><p class="l">${label}</p>${body}</div>`;
  const sizes = (list, id) => `<div class="sizes">${list.map(s => `<figure>${mk(s, id || opt(s))}<figcaption>${s}px${id ? '' : ' · ' + { m: 'mark', m32: 'mark-32', m16: 'mark-16' }[opt(s)]}</figcaption></figure>`).join('')}</div>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mark preview · Arjun Murali</title>
<link rel="icon" href="favicon/favicon.svg" type="image/svg+xml"><link rel="icon" href="favicon/favicon.ico" sizes="any">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@400;500&family=Hanken+Grotesk:wght@400;500&family=Geist+Mono:wght@400&display=swap" rel="stylesheet">
<style>
:root{--ink:#060A14;--text:#E9EEF8;--accent:#FFC56B;--soft:#B4C3E0;--muted:#8C9AB5;--rule:rgba(233,238,248,.14);--mono:"Geist Mono",ui-monospace,Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--text);font:400 15px/1.6 "Hanken Grotesk",system-ui,sans-serif}
i,em{font-style:normal}
.wrap{max-width:80rem;margin:0 auto;padding:0 clamp(1rem,4vw,3rem)}
header{padding:4rem 0 2.5rem;border-bottom:1px solid var(--rule)}
h1{font:500 clamp(2.2rem,5vw,4rem)/1 "Shippori Mincho",serif;letter-spacing:-.03em;margin:.8rem 0}
h2{font:500 1.6rem/1.1 "Shippori Mincho",serif;letter-spacing:-.02em;margin:0 0 .4rem}
.l{font:400 11px/1.4 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--soft);margin:0 0 1rem}
.l b{font-weight:400;color:var(--accent)}
section{padding:3rem 0;border-bottom:1px solid var(--rule)} section>p{color:var(--soft);max-width:46rem;margin:0 0 1.5rem}
.row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--rule);border:1px solid var(--rule);border-radius:14px;overflow:hidden}
.g{padding:1.25rem 1.25rem 2rem;min-height:14rem;display:flex;flex-direction:column;gap:1rem;align-items:flex-start}
.g--dark{background:radial-gradient(120% 120% at 60% 120%,#12348A 0%,#0B1F4D 30%,#060A14 68%);color:var(--text)}
.g--light{background:#E9EEF8;color:var(--ink)} .g--light .l{color:rgba(6,10,20,.6)}
.g--accent{background:var(--ink);color:var(--accent)}
.big{display:grid;place-items:center;width:100%;flex:1}
.sizes{display:flex;flex-wrap:wrap;align-items:flex-end;gap:1.25rem}
.sizes figure{margin:0;display:grid;justify-items:center;gap:.4rem} figcaption{font:400 10px/1 var(--mono);letter-spacing:.08em;opacity:.6}
.lock{max-width:100%;height:auto}
.fav{display:flex;flex-wrap:wrap;gap:2rem;align-items:flex-end}
.fav figure{margin:0;display:grid;gap:.5rem;justify-items:start}
.px img,img.px{image-rendering:pixelated}
.tab{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px 8px 0 0;font:13px system-ui,sans-serif;width:15rem}
.tab--light{background:#fff;color:#222}.tab--dark{background:#202124;color:#e8eaed}
.og img,.wide{width:100%;max-width:1200px;height:auto;border:1px solid var(--rule);border-radius:10px;display:block}
@media (max-width:860px){.row{grid-template-columns:1fr}}
</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="m" viewBox="${MARK_VB}">${markInner}</symbol><symbol id="m32" viewBox="0 0 32 32">${m32Inner}</symbol><symbol id="m16" viewBox="0 0 16 16">${m16Inner}</symbol><symbol id="lh" viewBox="${horizVB}">${horizInner}</symbol><symbol id="ls" viewBox="${stackVB}">${stackInner}</symbol></svg>
<header><div class="wrap">
<p class="l"><b>Identity</b> · final artwork · 30 November 2026</p>
<h1>Stone to code</h1>
<p style="color:var(--soft);max-width:44rem;margin:0">The A is solid stone on the left and still code on the right: rows of zeros and ones on a terminal grid, the crossbar carried by a row of digits. There is one mark. At small sizes it is redrawn on the pixel grid with fewer, larger digits, so the zeros and ones can always be read. Everything below is drawn at its real size.</p>
</div></header>
<main class="wrap">
<section><p class="l"><b>01</b> · The mark</p><h2>mark.svg</h2><p>Nineteen digits in eight rows; the sixth row carries the crossbar. For 64 px and larger.</p>
<div class="row">${grounds.map(([g, l]) => cell(g, l, `<div class="big">${mk(300, 'm')}</div>`)).join('')}</div></section>
<section><p class="l"><b>02</b> · Optical sizes</p><h2>The same mark at every size</h2><p>mark.svg from 64 px, mark-32.svg (six pixel digits) from 32 to 63 px, mark-16.svg (a 1 above a 0) from 16 to 31 px. Each size shows the drawing meant for it.</p>
<div class="row">${grounds.map(([g, l]) => cell(g, l, sizes([128, 96, 64, 48, 32, 24, 16]))).join('')}</div>
<img src="preview-sizes.png" alt="The mark at 128, 64, 48, 32 and 16 px, then 32 and 16 enlarged eight times" style="margin-top:1.5rem;max-width:100%;height:auto;display:block;border-radius:10px"></section>
<section><p class="l"><b>03</b> · Why the optical sizes exist</p><h2>mark.svg pushed too small</h2><p>The full drawing at 48, 32 and 16 px. At 48 the digits are soft but can still be made out; at 32 they close up into grey; at 16 they are gone. Do not use mark.svg below 64 px.</p>
<div class="row">${grounds.map(([g, l]) => cell(g, l, sizes([64, 48, 32, 16], 'm'))).join('')}</div></section>
<section><p class="l"><b>04</b> · Lockups</p><h2>With the name</h2><p>${outlined ? 'The name is converted to outlines.' : 'Provisional: the name here is live text in Shippori Mincho (loaded from Google Fonts for this preview). The delivered lockups are the *.text.svg files until the font file is supplied and the build is re-run.'} In the horizontal lockup the capitals run from the apex of the counter to the foot of the crossbar. Use the lockups at 64 px tall and up.</p>
<div class="row" style="grid-template-columns:1fr">${grounds.map(([g, l]) => cell(g, l, `<div style="display:flex;flex-wrap:wrap;gap:2.5rem 4rem;align-items:center">${lockH(120)}${lockH(64)}</div>`)).join('')}</div>
<div class="row" style="margin-top:1.5rem">${grounds.map(([g, l]) => cell(g, l, `<div class="big">${lockS(240)}</div>`)).join('')}</div></section>
<section><p class="l"><b>05</b> · Favicons</p><h2>favicon/</h2><p>PNG files at 1:1, then enlarged without smoothing so the pixels can be judged. The 16 px icon is mark-16, the 32 and 48 px icons are mark-32, and the touch and app icons use the full mark. favicon.svg is mark-16 and switches between ink and light with the browser's colour scheme.</p>
<div class="fav">${[16, 32, 48].map(s => `<figure><img src="favicon/favicon-${s}.png" width="${s}" height="${s}" alt="${s} px favicon"><figcaption>${s}px</figcaption></figure>`).join('')}
<figure class="px"><img src="favicon/favicon-16.png" width="128" height="128" alt="16 px favicon enlarged"><figcaption>16px × 8</figcaption></figure>
<figure class="px"><img src="favicon/favicon-32.png" width="128" height="128" alt="32 px favicon enlarged"><figcaption>32px × 4</figcaption></figure>
<figure><img src="favicon/apple-touch-icon.png" width="180" height="180" alt="Apple touch icon"><figcaption>apple-touch 180</figcaption></figure>
<figure><img src="favicon/icon-512.png" width="200" height="200" alt="512 icon"><figcaption>icon-512 (shown at 200)</figcaption></figure></div>
<div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin-top:2rem">
<div class="tab tab--light"><svg viewBox="0 0 16 16" width="16" height="16" fill="#060A14" aria-hidden="true"><use href="#m16"/></svg>SVG, light scheme</div>
<div class="tab tab--dark"><svg viewBox="0 0 16 16" width="16" height="16" fill="#E9EEF8" aria-hidden="true"><use href="#m16"/></svg>SVG, dark scheme</div>
<div class="tab tab--light"><img src="favicon/favicon-16.png" width="16" height="16" alt="">PNG on light</div>
<div class="tab tab--dark"><img src="favicon/favicon-16.png" width="16" height="16" alt="">PNG on dark</div></div></section>
<section class="og"><p class="l"><b>06</b> · Social card</p><h2>og/og-image.png</h2><p>1200 × 630.${nameFont && nameFont.standin ? ' Provisional: the name in this PNG is set in Yu Mincho as a stand-in, because Shippori Mincho is not on this machine. Re-run the build with the font in place to replace it.' : ''}</p>
<img src="og/og-image.png" width="1200" height="630" alt="Social card: the mark, the name Arjun Murali and the line Made to measure. Built to last."></section>
</main>
<footer class="wrap" style="padding:2rem 0 4rem;color:var(--muted)"><p>No trade mark search has been done for this mark.</p></footer>
</body></html>\n`;
  w('preview.html', html);
}
console.log({ digits: field.n, perRow: field.rows, maxX: f(field.maxX), outlined, nameFont: nameFont && nameFont.label, horizVB, stackVB });


