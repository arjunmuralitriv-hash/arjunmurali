# ui-styling variant — notes

**Direction.** The skill is a shadcn/ui + Tailwind system skill, not an art-direction one, so it led to a token-first build: a shadcn theme, a strict 12-column grid, and shadcn component patterns restyled into a ruled editorial index. Its canvas reference ("huge words, tiny labels", vast negative space, text whispered) set the composition. Sections are numbered as chapters of a sculpture: block, measure, tools, work, commission.

**Typefaces.** Zodiak 300/400 (Fontshare) for display only: a sharp contemporary serif, sturdier than Cormorant. Switzer 400/500 (Fontshare) for body and UI. Geist Mono 400 (Google) for tiny labels and numerals.

**Tokens (HSL).** `--background 222 40% 4%`, `--foreground 214 32% 92%`, `--card/--popover 221 38% 6%`, `--muted 220 32% 9%`, `--muted-foreground 216 18% 70%`, `--secondary 218 58% 14%`, `--border 217 34% 17%`, `--input 217 30% 30%`, `--ring 212 92% 68%`, `--primary/--accent 10 86% 60%` (vermilion), `--primary-foreground 222 45% 5%`, `--radius 0.125rem`; blue light: `--blue-deep 221 72% 20%`, `--blue 216 84% 42%`, `--blue-light 212 92% 68%`.

**60-30-10.** Black is the page ground. Blue appears only as light: radial washes in hero, approach, work, contact, plus hairlines and focus ring. Vermilion is confined to primary buttons, chapter labels, one rule and error borders. Proportions are judged by eye, not measured.

**Skill patterns used.** CSS-variable theme with `hsl(var(--x))`; `@layer base/components/utilities`; Button (default, outline, sm), Badge (outline), Label/Input/Select/Textarea, focus-visible ring, sr-only, skip link, disclosure menu with `aria-expanded`, `role="status"` form message, mobile-first breakpoints (768/1024). Hand-written CSS; Tailwind CDN not loaded.

**Not verified.** Legibility over the real 3D figure (labels fall to about 2.6:1 on the brightest blue; text currently sits on the dark side). Real devices, Safari, Firefox, screen readers. Fontshare weights load separately per family link.
