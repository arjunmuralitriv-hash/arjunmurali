# Arjun Murali: portfolio site (Next.js)

The Next.js port of the static prototype in `../prototypes/story/` (home page, the real-time WebGL story behind it, and the case studies). The prototype stays the reference for look and behaviour; this app is the production codebase.

## Run

Requires Node 20.9+ (tested on Node 25).

```bash
npm install
npm run dev          # http://localhost:3000 (development: the scene's test helpers are on)
npm run build        # production build, statically prerendered
npm run start        # serve the build (add -- -p 3100 for another port)
npm run lint
npx tsc --noEmit
```

Environment: `NEXT_PUBLIC_SITE_URL` (the canonical origin, used for metadata, the sitemap and robots). It falls back to `http://localhost:3000`. There are no secrets.

URL switches kept from the prototype: `?accent=vermilion` (compare the alternative accent), `?model=giuliano` (swap the figure), `?maps=0` (skip the baked maps). In a production build, `?debug=story` exposes the scene's test helpers.

## Folder map

```
app/
  layout.tsx            html/body, fonts (next/font), metadata defaults, skip link, header, footer, motion root
  fonts.ts              Shippori Mincho, Hanken Grotesk, Geist Mono as --font-display / --font-body / --font-mono
  page.tsx              home page: room, scene, vignette, the seven [data-scene] sections
  work/[slug]/page.tsx  short case studies, statically generated (generateStaticParams, generateMetadata)
  robots.ts, sitemap.ts
  styles/               site.css (tokens, glass, layout, footer), motion.css, story.css (scene labels), case-study.css
components/
  navigation/           Header (mobile menu), Footer, SectionLink, SkipLink
  sections/             Hero, Approach, Capabilities, Process, Expertise, SelectedWork, Contact
  three/                Scene (client canvas host), SceneLoader (next/dynamic, ssr: false)
  motion/               MotionRoot (Lenis, word reveals, springs, pointer ring, header), Reveals, PinFade
  contact/              EnquiryForm (prototype: validates, sends nothing)
  ui/                   RichText, Chapter, ButtonLink, Button, Badge, GridRules
content/
  site.ts, home.ts      identity, navigation, footer and home copy, as typed data
  projects/             listings.ts (home list and footer), types.ts (Project), one file per short case study, index.ts
lib/
  site.ts               SITE_IS_PUBLIC, SITE_URL, robots meta
  story/                the WebGL2 engine: story.ts (startStory), geometry, shaders, loaders, timeline, tags, gl, math
  motion/               text reveals, springs and pointer ring, the shared Lenis instance
public/assets/          terpsichore/ and giuliano/ (mesh + 4K and 2K maps), logos/ (five project marks)
```

## Publishing switch

`lib/site.ts` holds `SITE_IS_PUBLIC = false`. While it is false, `robots.txt` disallows everything and every page carries `noindex, nofollow`. Flip it only when the placeholders below are resolved and the client logos are cleared for publication.

## Still placeholder

- Project status on the home list: `[status]` for every project. On case-study pages an unconfirmed status is left out.
- Contact details in the footer: `[email]`, `[LinkedIn]`.
- Budget ranges in the enquiry form: `[ranges to be supplied]`.
- The enquiry form sends nothing and says so ("Prototype only. Nothing has been sent."). There is no API route yet.
- Client logos are shown (formed in dust) without confirmed publication permission.
- Case-study galleries render only when real image files exist (`images[].src`); none do yet.
- Case-study copy comes from `docs/content/case-studies/short/*.json`; each file's `open` questions are unanswered.

## Deviations from the project spec (CLAUDE.md section 6)

- **No Tailwind.** The prototype's hand-written CSS is ported as is, so the look does not drift. A Tailwind migration is a later decision.
- **No Three.js / React Three Fiber.** The prototype's raw WebGL2 engine is kept and ported to TypeScript (`lib/story`). Rebuilding it in R3F is a later decision.
- **Cache Components off.** create-next-app 16.4 enables `cacheComponents`; with it, Next keeps recently visited routes mounted but hidden, which would leave a second copy of the home page's ids and sections in the document. Nothing here needs it.

## Notes on the port

- The engine exposes `startStory(canvas, options) → Promise<{ running, dispose }>`. No top-level await and no globals; `go`, `jump`, `look` and `__cam` exist only in development or with `?debug=story`. `dispose()` stops the frame loop, removes every listener and DOM label, aborts pending loads and deletes all GL objects; the Scene component also loses the context and removes the canvas, so a remount starts clean.
- The scene's labels used to be styled by a `<style>` the script injected; those rules now live in `app/styles/story.css`.
- Headings are split into words after hydration rather than before first paint, so `story.css` holds an unsplit heading back for at most 2.5 s.
- The prototype's HUD hooks (`#mdl`, `#fps`, `#scn`, `#play`, `.cap`) and the `capture` helper are not ported: the site page never had those elements.
- Case studies use the shared home footer and a short layout (summary, what was built, one figure, stack, method, call to action) instead of the prototype's ten-section pages.
