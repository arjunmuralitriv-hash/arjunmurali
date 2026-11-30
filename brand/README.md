# Arjun Murali · mark

A capital A, solid stone on the left and still code on the right. The right half is set as zeros and ones on a terminal grid, eight rows, with the crossbar carried by a row of digits at the crossbar's own height. Code becoming the made thing.

There is **one mark**. At small sizes it is redrawn on the pixel grid with fewer, larger digits (optical sizes), so the zeros and ones can be read at every size it is used. These are the same mark, not an alternative logo.

Open `preview.html` in a browser to see everything at real size on dark, light and accent grounds. `preview-mark-large.png` and `preview-sizes.png` are quick images for review.

## Files

| File | Use |
|---|---|
| `mark.svg` | The mark. 19 digits in 8 rows (1, 2, 2, 3, 2, 4, 3, 2). Use from **64 px** up, and in print from 18 mm. |
| `mark-32.svg` | Optical size for **32 to 63 px**: drawn on a 32-pixel grid with six pixel digits (1 / 0 / 10 / 01). |
| `mark-16.svg` | Optical size for **16 to 31 px**: drawn on a 16-pixel grid, the stone half with a single 1 above a single 0 standing in for the right leg. |
| `lockup-horizontal.text.svg` | Mark and name side by side. The name's capitals run from the apex of the counter to the foot of the crossbar. Use at 64 px tall and up. |
| `lockup-stacked.text.svg` | Mark above, name centred below. |
| `color/` | The same artwork with the colour baked in, `-on-dark` (#E9EEF8), `-on-light` (#060A14), `-accent` (#FFC56B), for `mark`, `mark-32`, `mark-16` and the horizontal lockup. For email, documents and design tools where `currentColor` is unavailable. |
| `favicon/favicon.svg` | `mark-16`; ink in a light browser scheme, #E9EEF8 in a dark one. |
| `favicon/favicon-16.png` | `mark-16` on an ink tile. |
| `favicon/favicon-32.png`, `favicon-48.png` | `mark-32` on an ink tile. |
| `favicon/favicon.ico` | The 16, 32 and 48 PNGs. |
| `favicon/apple-touch-icon.png`, `icon-512.png` | The full mark on ink (180 and 512 px). |
| `og/og-image.png`, `og/og-image.svg` | 1200 × 630 social card. **Provisional**, see below. |
| `alt/retired/` | The earlier banded "solid" companion, kept for the record only. Do not use. |
| `src/` | `build.mjs` regenerates every file above; `marks.mjs` holds the geometry and the digit sequence; `ttf.mjs` converts text to outlines. Run `node brand/src/build.mjs` from the repository root (it borrows `sharp` from `web/node_modules`). |

The master SVGs use `currentColor`: inline them and set `color` in CSS. Opened on their own they show black. Choose the drawing by the size it is shown at:

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

## Where the digits stop reading

| Size | Drawing | What the digits look like |
|---|---|---|
| 128 px and up | `mark.svg` | Crisp, unmistakable 0s and 1s. |
| 64 px | `mark.svg` | About 5 px tall; readable as 0 and 1, a little soft. |
| 48 px | `mark.svg` | Soft; can be made out with effort. Use `mark-32` instead. |
| 32 px | `mark.svg` | Grey texture; the digits are lost. **Never use `mark.svg` below 64 px.** |
| 32–63 px | `mark-32.svg` | Pixel digits, crisp at 32, slightly soft at 48. |
| 16–31 px | `mark-16.svg` | A clear 1 and 0. The A is carried by the stone half; this is the minimum. |

Nothing is drawn for sizes below 16 px.

## Name in the lockups: font still needed (provisional)

Shippori Mincho is not on this machine and nothing was downloaded.

- The lockups are delivered with live text (`*.text.svg`, font stack `'Shippori Mincho', 'Yu Mincho', 'Hiragino Mincho ProN', serif`, weight 500). Their width is an estimate with spare room on the right.
- To outline the name, put **`ShipporiMincho-Medium.ttf`** (Shippori Mincho, weight 500, static TTF from the Google Fonts family download, SIL Open Font License) at `brand/src/fonts/ShipporiMincho-Medium.ttf` and run the build. It writes `lockup-horizontal.svg` and `lockup-stacked.svg` with outlines and a tight viewBox and rebuilds the social card. Then delete the `*.text.svg` files.
- The outliner does not read GPOS kerning; check the spacing of "Arjun Murali" by eye afterwards.
- `og/og-image.png` currently sets the name in **Yu Mincho as a stand-in** and the line in Geist (not Geist Mono). Do not publish it until it has been rebuilt with Shippori Mincho.

## Clear space

The unit is **X = the width of the A's leg** (16 units in the mark's 100-unit drawing box, about a fifth of the A's height). Keep at least 1X clear on every side of the mark, measured from the outermost ink, and 1X around a lockup. The gap between mark and name is fixed in the artwork.

## Colour

| Role | Hex |
|---|---|
| Mark on dark grounds | #E9EEF8 |
| Mark on light grounds | #060A14 (ink) |
| Accent mark, dark grounds only | #FFC56B |
| Grounds | ink #060A14, void #03050A, surfaces #0A1120 / #0F1A30, blue light #0B1F4D → #12348A → #1E56E0, light #E9EEF8 |

The mark is always one flat colour. Use the accent version for a single moment (a cover, a stamp), not everyday, and never on a light ground.

## Do not

- Use `mark.svg` below 64 px, `mark-32.svg` below 32 px, or anything below 16 px.
- Use the retired banded drawing, or invent another simplified version.
- Recolour outside these values, or give the stone and the digits different colours.
- Add effects: glows, shadows, gradients, outlines, textures.
- Stretch, skew, rotate or re-proportion it; scale it uniformly only.
- Retype, rearrange or regenerate the digits, or add more. They are fixed artwork.
- Set the name in another typeface, or in italics.
- Place it on photographs or busy grounds where the digits lose contrast.

## Legal

No trade mark search has been done. Before registering or relying on this mark commercially, have a search run in the relevant classes and countries.
