# Mayne's Room

Personal portfolio of Mayne Murray. The whole site is one page: you stand inside a 3D bedroom, in first person, and never leave it. Scroll for a guided tour, or walk around yourself. Click anything that glows to find out something about Mayne.

Live: https://mmur2x.github.io/PersonalWebsite/

The page itself is plain HTML, CSS and JavaScript (`index.html`, `assets/css/site.css`, `assets/js/site.js`). The room is a Blender scene with baked lighting, shown with three.js. It has two build steps, and both are documented in **[tools/room-build/README.md](tools/room-build/README.md)**:

1. **The model** (Blender → `assets/models/`): bake the lighting, export, convert the lightmaps, compress. Scripts are in `tools/room-build/`. The .blend sources live in `art-source/`, which is git-ignored.
2. **The viewer** (`tools/room-site/room.src.js` → `assets/js/room.js`): run `npm install` once, then `npm run build` in `tools/room-site`. Edit `room.src.js`, never the minified `room.js`.

## Three ways to move

- **Tour:** scroll. The camera walks doorway → desk → shelf → wall of frames → bed. The nav, the side dots and the chevron jump between stops.
- **Walk around:** press W A S D (or a "Walk around" button). Drag to look; Q/E or the arrow keys turn.
  - On a phone, a stick appears bottom-left to walk, and you drag anywhere to look.
  - Scrolling, Esc or "Back to the tour" returns to the tour.
- **Click a dot:** the camera walks up to that object and a drawer opens with the detail. Dots are green until viewed, then red with a "Viewed" tag. "Found" progress lives in memory only and starts at 0 on every visit.

## How it works

| Piece | Where | What it does |
| --- | --- | --- |
| The room | `tools/room-site/room.src.js` (built to `assets/js/room.js`) | Loads `assets/models/room.glb` (or `room-mobile.glb` on phones) and the KTX2 lightmaps. It mixes the four lighting layers (night, lamps, desk lamp, daylight) and runs the camera. The canvas is fixed behind the page. |
| The film | `<section id="film">` in `index.html` | An empty, tall scroll track. `p` is how far through it you are (0 to 1). |
| Overlays | `.layers` in `index.html` | Fixed copy. Each `.fx` fades in at `data-in` and out at `data-out` (values of `p`). |
| Hotspots | `.spot[data-spot]` | Dots pinned to objects (`spot_*` empties in the model). Clicking one opens the drawer and counts toward "found". |
| Drawer text | `DETAIL` in `assets/js/site.js` | What each object says. Most of it is lifted from the detail sections lower on the page, so edit the text there. |
| Details | `.after` in `index.html` | Experience (with inline-SVG illustrations), projects, skills, about and contact. They slide up over the dimmed room. |

## Things you will want to edit

- **Tour path:** `CAM` in `room.src.js`. Each row is `[p, where you stand, what you look at]`. `STOPS` are the values of `p` that the nav, dots and chevron jump to.
- **Walking feel:**
  - In `room.src.js`: `WALK_SPEED`, `TURN_SPEED`, `BODY` (how close you can get to furniture) and `FOLLOW`.
  - In `site.js`: `LOOK_MOUSE` and `LOOK_TOUCH`.
  - Furniture you cannot walk through comes from the `col_*` boxes in the model.
- **Where a hotspot sits, and how close the camera walks up:** `SPOT` in `room.src.js`. The position is taken from the model's `spot_*` empty when there is one.
- **Furniture, lights, pictures in the room:** in Blender (`art-source/mayne-room.blend`). Then re-bake and re-export as described in `tools/room-build/README.md`. The screen and poster artwork is drawn by `art-source/art/art.html` and is all original.
- **Fade speed of the overlays:** `FADE` in `site.js`.
- **Intro length:** `introT / 2.6` in `room.src.js` (seconds).
- **Colours and type:**
  - Colours are the tokens at the top of `assets/css/site.css`; the dark theme in use is the `:root[data-theme="dark"]` block. The "MAYNE'S ROOM" and "LAMPLIGHT" blocks further down override them for the room.
  - The theme is warm lamplight: near-black browns, cream text and one amber accent (`--accent`, `--glow`). Notes and the drawer are cream paper cards.
  - The "Walk around" buttons are amber keys with a sweeping sheen and a pulsing glow (`.key--walk` and `.sheen` in `site.css`). They keep going while the landing page or the dock is in view, pause when hidden, and stop once walk mode has been used.
  - Type is Inter (SIL Open Font License), self-hosted in `assets/fonts/`.
- **Résumé:** replace `assets/docs/mayne-murray-resume.pdf`.

## Fallbacks and performance

- **No WebGL or no JavaScript:** the overlays become a normal stacked page over a still of the room (`assets/images/room-still*.webp`), and every detail is still reachable.
- **Reduced motion:** no intro, no camera easing, no pulsing or sweeping buttons, and the illustrations stay still.
- **Performance:**
  - The room only redraws while something moves, and all lighting is baked.
  - Weak GPUs (integrated laptop graphics, phones) draw at 1 canvas pixel per CSS pixel while moving, and fewer if they fall behind.
  - The frame you stop on is redrawn sharp (supersampled). `?sharp=0` turns that off.
  - `?debug` exposes `Room.bench(seconds)` for frame timing.

## Run it locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Old page addresses (`experience.html`, `projects.html` and so on) redirect into the single page.

### The time outside

The sky, the light through the window and the street all follow a clock. It starts at the visitor's own local time, and a whole day passes every `DAY_LEN` seconds (six minutes); change that number in `room.src.js`. From the browser console, `Room.time(18.5)` pins it to an hour and `Room.time(null)` lets it run again.
