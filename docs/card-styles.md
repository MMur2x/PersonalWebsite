# Card styles for the leadership deck

The About section's right column is a deck of six cards (`.deck__card` in `index.html`, styled in `assets/css/site.css`).
This page keeps ten other looks it could take. Each is a drop-in: add the class to the six `<article class="deck__card panel">`
elements (or move the rules onto `.deck__card` itself) and the layout, type scale and card number stay as they are.

All of them use the site's own tokens from the lamplight theme (`:root[data-theme="dark"]` in `site.css`):

| Token | Value | Used for |
| --- | --- | --- |
| `--accent` | `#eeb26a` | the one amber accent: role line, bullets, the card number |
| `--glow` | `#eeb26a` | lamplight glows (the Walk button's halo, loader bar) |
| `--warm` | `#ffd98a` | the brightest warm highlight (bulbs) |
| `--ink` / `--ink-2` / `--ink-3` | `#f4efe6` / `#cfc6b8` / `#9a9082` | the cream text scale on dark |
| `--panel`, `--edge`, `--line` | translucent browns and creams | glass panels, hairlines |
| paper | `#f3ecdd` with ink `#1a1714` | the cream paper cards (notes, drawer, experience cards) |

Contrast figures are WCAG 2 ratios for the card's body text on its background, computed on the solid colours given. Every
option keeps body text at 4.5:1 or more, except where it depends on the room showing through (4 and 6), which must be
measured over the live room.

## The shipped default: frosted glass

A dark, slightly translucent panel (`.panel`: `var(--panel)` over the room, a hairline `var(--edge)` border and a soft
shadow) with cream text, the role in amber and a hairline under it. It sits quietly next to the About card, which uses the
same panel, so the two columns read as a pair. This stays the default; the rest are alternatives.

- Legibility: `--ink-2` on `#221d18` is 9.9:1; the amber role line 8.9:1.
- Motion and cost: no animation; the deck's own card turn animates `transform` and `opacity` only.

## 1. Cream paper

The same paper as the experience cards and the drawer, so the leadership deck reads as part of the same stack of documents.
It is the warmest option and makes the deck the brightest thing on screen, which suits it if leadership should lead.

```css
.deck__card.is-paper {
  background: #f3ecdd;
  background-image: linear-gradient(175deg, rgba(255, 255, 255, .5), rgba(255, 255, 255, 0) 30%),
                    repeating-linear-gradient(0deg, rgba(120, 96, 60, .035) 0 1px, transparent 1px 3px);
  border-color: rgba(60, 45, 25, .2);
  --ink: #14110d; --ink-2: #1a1714; --ink-3: #4a3f33; --line: rgba(60, 45, 25, .2);
}
.deck__card.is-paper .card__org,
.deck__card.is-paper::after { color: #94541d; }   /* the amber deepened for paper */
```

- Legibility: `#1a1714` on `#f3ecdd` is 15.2:1; the deepened amber `#94541d` 5.0:1. Plain `--accent` on paper is only
  1.6:1, so it must not be used for text here.
- Motion and cost: none; one extra gradient layer, painted once.

## 2. Lamplit top edge

The dark card, lit from above: a thin amber line along the top edge fading out to the sides, and a faint warm wash under it,
as if the desk lamp were just above the card. Subtle, and it ties the deck to the room's lighting.

```css
.deck__card.is-lamplit {
  background:
    radial-gradient(120% 60% at 50% 0%, color-mix(in srgb, var(--glow) 14%, transparent), transparent 70%),
    #221d18;
  box-shadow: var(--shadow), inset 0 1px 0 color-mix(in srgb, var(--glow) 70%, transparent);
}
```

- Legibility: the wash is at most 14% amber, behind the date line only; body text stays near the default's 9.9:1.
- Motion and cost: static; the gradient is painted once with the card.

## 3. Ruled index card

Cream card stock with faint ruled lines and an amber margin rule on the left, like a note card pinned to the board. The
lines give the empty space on a short card a texture, so it never looks blank.

```css
.deck__card.is-index {
  background: #f3ecdd repeating-linear-gradient(180deg, transparent 0 31px, rgba(120, 96, 60, .14) 31px 32px);
  background-position: 0 18px;
  box-shadow: var(--shadow), inset 34px 0 0 -32px #c96f3b;   /* the margin rule */
  --ink: #14110d; --ink-2: #1a1714; --ink-3: #4a3f33; --line: rgba(60, 45, 25, .2);
}
.deck__card.is-index .card__org { color: #94541d; }
```

- Legibility: as cream paper (15.2:1). Keep the ruled lines under 15% opacity so they never cut through letters.
- Motion and cost: none.

## 4. Smoked glass with an amber rim

A darker, more see-through glass that blurs the room behind it, with a one-pixel rim that runs from amber at the top left to
nothing at the bottom right. Feels the most "product UI" of the set.

```css
.deck__card.is-smoked {
  background: rgba(18, 15, 12, .62);
  -webkit-backdrop-filter: blur(18px) saturate(1.3); backdrop-filter: blur(18px) saturate(1.3);
  border: 1px solid transparent;
  background-clip: padding-box;
}
.deck__card.is-smoked::before {   /* the rim: a gradient border drawn with a mask */
  content: ""; position: absolute; inset: -1px; border-radius: inherit; padding: 1px; pointer-events: none;
  background: linear-gradient(135deg, var(--accent), transparent 55%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude;
}
.low-gpu .deck__card.is-smoked { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgba(22, 19, 16, .94); }
```

- Legibility: 10.9:1 where the room behind is dark; over the brightest part of the room (the window by day) it is lower
  and has to be measured over the live room (`checks/a11y-audit.mjs`). The `.low-gpu` fallback keeps it solid.
- Motion and cost: `backdrop-filter` re-blurs whenever the room behind moves (scrolling the tour), which costs GPU time on
  integrated graphics and phones; that is why the fallback switches it off there.

## 5. Polaroid

A cream frame with a deeper bottom border, a strip of tape at the top and a small tilt, like a photo pinned beside the desk.
Playful; it matches the sticky notes in walk mode.

```css
.deck__card.is-polaroid {
  background: #f3ecdd; border: 0; border-radius: 6px;
  padding-bottom: calc(var(--pad) + 28px);
  box-shadow: 0 18px 40px -18px rgba(0, 0, 0, .7), 0 2px 4px rgba(0, 0, 0, .25);
  --ink: #14110d; --ink-2: #1a1714; --ink-3: #4a3f33; --line: rgba(60, 45, 25, .2);
}
.deck__card.is-polaroid::before {   /* tape */
  content: ""; position: absolute; left: 50%; top: -9px; width: 82px; height: 22px; margin-left: -41px;
  background: rgba(236, 222, 180, .78); box-shadow: 0 2px 4px rgba(0, 0, 0, .25); rotate: -2deg;
}
.deck__card.is-polaroid .card__org { color: #94541d; }
```

- Legibility: 15.2:1. The deck's tilt is already applied to the cards behind; the top card stays square, so text is
  never rotated.
- Motion and cost: none beyond the deck's own turn.

## 6. Outline only

No fill at all: a single cream hairline and the text straight on the room, with a soft dark scrim behind the text block for
legibility. The lightest-weight option; it lets the 3D room show through the most.

```css
.deck__card.is-outline {
  background: radial-gradient(90% 80% at 40% 50%, rgba(12, 10, 8, .72), rgba(12, 10, 8, .35));
  border: 1px solid color-mix(in srgb, var(--ink) 38%, transparent);
  box-shadow: none;
}
```

- Legibility: depends on the room behind it, so it cannot be given as one number; the scrim darkens the room under the
  text, but measure it by night and by day with `checks/a11y-audit.mjs`, which grades text over the live room.
- Motion and cost: none.

## 7. Spotlight

The card is lit by a soft circle of warm light from the top left, where the date and title sit, falling off to near-black
at the bottom right. It gives the shortest cards a natural focal point and makes the empty corner look intended.

```css
.deck__card.is-spot {
  background:
    radial-gradient(70% 70% at 18% 12%, color-mix(in srgb, var(--warm) 12%, #2a231c), transparent 75%),
    #17130f;
}
```

- Legibility: body text over the lightest point (`#443929`) is 6.7:1, at the darkest 10.9:1.
- Motion and cost: static. (A version that follows the pointer, like the About card's glare, would need `--mx`/`--my`
  updates on pointer move; keep that off under reduced motion and on touch.)

## 8. Walnut tray

A dark wood panel in the room's own walnut tones, with a fine grain and a lighter inner bevel, as if the card were a
plaque on the shelf. The most "in the room" of the set.

```css
.deck__card.is-walnut {
  background:
    repeating-linear-gradient(92deg, rgba(255, 220, 170, .025) 0 2px, transparent 2px 7px),
    linear-gradient(180deg, #3a2a1d, #2a1e15);
  box-shadow: var(--shadow), inset 0 0 0 1px rgba(255, 220, 170, .08), inset 0 2px 0 rgba(255, 220, 170, .1);
}
```

- Legibility: `--ink-2` on `#2a1e15` is 9.6:1; on the lighter top `#3a2a1d` 8.1:1. Keep the grain at 2.5% so it
  never reads as stripes behind the letters.
- Motion and cost: none.

## 9. Inset well

The opposite of a raised card: the text sits in a shallow well pressed into the panel, with inner shadows on the top and
left. Calm and solid, and it keeps the deck from competing with the About card.

```css
.deck__card.is-well {
  background: #1a1612;
  border-color: rgba(255, 240, 220, .06);
  box-shadow: inset 0 3px 10px rgba(0, 0, 0, .55), inset 0 -1px 0 rgba(255, 240, 220, .06);
}
```

- Legibility: `--ink-2` on `#1a1612` is 10.6:1.
- Motion and cost: none. The deck's stacked cards behind should keep their raised shadow so the stack still reads.

## 10. Amber spine

A narrow amber band down the left edge, with the date set vertically in it, and the dark card to its right. It turns the
date into structure and gives every card the same strong left edge, whatever its length.

```css
.deck__card.is-spine { padding-left: calc(clamp(24px, 3.4vw, 48px) + 44px); }
.deck__card.is-spine::before {
  content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 44px; border-radius: var(--r) 0 0 var(--r);
  background: linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 70%, #5a3a1c));
}
.deck__card.is-spine > .mono:first-child {
  position: absolute; left: 0; top: 0; width: 44px; height: 100%; padding: var(--pad) 0 0; margin: 0;
  writing-mode: vertical-rl; rotate: 180deg; text-align: end; color: var(--on-accent);
}
```

- Legibility: the date in `--on-accent` (`#1d1610`) on the amber is 9.5:1. Vertical text is harder to read, which is
  why only the short date goes there, never the title.
- Motion and cost: none.

## Choosing

- To keep the dark room calm: the shipped frosted glass, 2 (lamplit edge), 7 (spotlight) or 9 (inset well).
- To make leadership stand out as much as the experience cards: 1 (cream paper) or 3 (ruled index card).
- For more personality: 5 (polaroid), 8 (walnut) or 10 (amber spine).
- Avoid 4 (smoked glass) on phones unless the `.low-gpu` fallback is kept, and check 6 (outline) over the room by day.

After switching, run `node checks/color-audit.mjs` and `node checks/a11y-audit.mjs <url> <out.json>` from `tools/checks`.
