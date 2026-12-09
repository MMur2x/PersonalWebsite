# Mayne's Room

Personal portfolio of Mayne Murray. The whole site is one page: you stand inside a 3D bedroom, in first person, and never leave it. Scroll for a guided tour, or walk around yourself. Click anything that glows to find out something about Mayne.

Live: https://mmur2x.github.io/PersonalWebsite/

The page itself is plain HTML, CSS and JavaScript (`index.html`, `assets/css/site.css`, `assets/js/site.js`). The room is a Blender scene with baked lighting, shown with three.js. It has two build steps, and both are documented in **[tools/room-build/README.md](tools/room-build/README.md)**:

1. **The model** (Blender → `assets/models/`): bake the lighting, export, convert the lightmaps, compress. Scripts are in `tools/room-build/`. The .blend sources live in `art-source/`, which is git-ignored.
2. **The viewer** (`tools/room-site/room.src.js` → `assets/js/room.js`): run `npm install` once, then `npm run build` in `tools/room-site`. Edit `room.src.js`, never the minified `room.js`. The same build makes the three toys (`play-cube.js`, `play-guitar.js`, `play-records.js`) and `found.js` (the found counter site.js uses, from `tools/room-site/lib/core.js`). `npm test` runs the tests (games, the record player, found total and reward, sound, loading bar).

## Three ways to move

- **Tour:** scroll. The camera walks doorway → desk → shelf → wall of frames → bed. The nav, the side dots and the chevron jump between stops.
  - On narrow screens (980 px and below) the nav's section links fold into a panel opened by one 44 px menu button, with 48 px rows (two columns on a phone on its side). At 480 px and below the Résumé button moves into the panel, so the bar holds only the name, the light switch and the menu. The button steps aside while walking, with a drawer open or in a game, so the panel never covers the walk bar, the stick, a drawer or the dock. Esc closes it and returns focus to the button.
- **Walk around:** press W A S D (or a "Walk around" button). Drag to look; Q/E or ← → turn, ↑ ↓ look up and down (not while a game, a drawer or a dialog is open).
  - On a phone, a stick appears bottom-left to walk, and you drag anywhere to look. The view follows your finger (drag right to look right, up to look up); with a mouse you drag the world instead (drag right turns left), as before.
  - The stick, the drag surface and the top bar exist only while walking: never during loading, the intro or the tour, and they step aside for a drawer or a game. Coming back with the browser's Back button never lands you mid-walk (the page leaves walk mode when it is hidden).
  - Scrolling, Esc or "Back to the tour" returns to the tour.
  - The first walk of a visit shows a sticky note with the things to play with. It closes with its × button (a 44 px target), after 25 seconds on screen, on going back to the tour or on opening a toy. Opening a drawer while walking only puts it aside: it hides, its seconds stop, and it comes back with the time it had left when the drawer closes. The seconds also stop while the tab is in the background.
- **Click a dot:** the camera walks up to that object and a drawer opens with the detail. Dots are green until viewed, then red with a "Viewed" tag. "Found" progress lives in memory only and starts at 0 on every visit.
  - Closing the drawer (its × button, Esc, or a click on the room outside it) puts you back where you opened it: on the tour at the same scroll position, or walking at the same place and heading with the walk bar and stick back. The keyboard focus goes back to the dot that opened it.
  - The total is the number of `.spot` buttons in `index.html` that have a `DETAIL` entry (the wall's far-off dot only points at the five frames), so adding a spot raises it by itself. It is 19 now: the Projects board counts once (its four pinned cards are part of it, not spots of their own).
  - Finding all of them slides in a small "You found everything" card (thanks, links, and two unlocks: a bonus song on the guitar, Jingle Bells, and a bonus record in the crate, The Entertainer).
  - The Projects pinboard beside the desk opens on an overview (what the four projects have in common, and each one by name), then one project per page: Previous and Next go round the overview and projects 1-4, and the count ("2 of 4") is of the projects. The board is one object until it is opened: one dot, and pointing at the board itself gives it the toys' grey glow; clicking the board or its dot opens the overview (from the tour or while walking). While that drawer is open, and only then, the four cards on the board can be picked: each has its own button laid over the card (a grey glow and a pointer on hover, at least 44 × 44 px, never under the drawer), Tab goes from the drawer to the cards and Enter opens one, and a card opens its project's page. The overview tags projects you have opened "Viewed". The camera stands a little closer while the drawer is open and goes back when it closes; closing it hides the card buttons again.
- **Use things:** the closet doors, the Rubik's cube on the desk, the guitar by the wardrobe and the record player (and the Projects board, which opens its drawer). Near them a cream chip says "Click to play" / "Click to open" / "Click to close" ("Tap" on a touch screen); clicking or tapping the object itself does the same (a press within ~34 px of the cube or the guitar counts on a phone). Pointing at one gives it a soft grey glow (the hotspots glow warm). The cube, the guitar and the record player work while walking, the doors from the tour too. Overlapping chips stack instead of covering each other. The first walk of a visit shows a small note listing the three toys (gone once one is opened). Press **?** (or the **?** in the walk bar) for one card with every control.
  - **The cube:** a How to play card on first open, then the instructions in two columns (mouse/touch, keys); on a phone a hideable "How to play" card and move buttons. Turn speed is the `TURN` block at the top of `tools/room-site/play/cube.js` (one move 500 ms, queued keys never under 300 ms, scramble 150 ms a move; reduced motion keeps it near-instant).
  - **The guitar:** How to play → the menu (Difficulty, Songs with dots and length, Instructions, Settings). Settings: volume and sound (the site's speaker switch), timing calibration, colour modes (deuteranopia, protanopia, tritanopia, high contrast; every lane also has its own shape), bigger notes, slower notes or Practice (can't be failed), reduce flashes, left-handed lane order and remappable keys. Esc goes back one level. Settings last for the visit. The song list shows your best score and stars per song and level for this visit; the cube's start card shows your best time and fewest moves ("New best!" when you beat them).
  - **The record player:** the camera looks down at the turntable and the room dims. How to use → the crate (record sleeves; 2 columns on a phone) → a record: the platter spins up, the arm swings over and the needle drops, then the music fades in. The player: Play/Pause, Previous/Next, a progress bar, Volume, 33/45 (45 plays faster and higher), Crackle, Play all / One record, Keep playing, Put it back. Drag the tonearm to move through the record (the music fades while it is held). Keys while it is open: Space, N / P, ← / → 10 s, 3 / 4, Esc one level back; none of them do anything elsewhere. With **Keep playing** on (the default) the record carries on after you put it back, and a "Now playing" pill appears beside the speaker (the name reopens the player; pause/play; stop). A guitar song pauses the record; it carries on afterwards. Six records plus a bonus one; the files are in `assets/audio/records/` (encoded by `tools/room-build/records_audio.py`) and the list is `RECORDS` in `tools/room-site/play/records-core.js`. Every recording is public domain or CC0, composition and performance: see `CREDITS.md`. A record streams when played; the service worker keeps a copy only after one has played for 15 s.

## Sound

Off until you press the speaker in the dock, start a guitar song or play a record (both switch it on). Every sound (the guitar game, the records, the closet doors, and the small sounds below) goes through one master volume in `room.src.js` (`soundMaster` in `tools/room-site/lib/core.js`), and nothing is made before you click, tap or press a key. Small synthesized sounds (`tools/room-site/lib/sfx.js`, Web Audio, no files), all far quieter than the music and skipped entirely while sound is off: the Rubik's cube clicks as each turn lands, the pinboard's drawer slides open and knocks shut, a pet option ticks when chosen, the cat purrs softly when you click it, and the guitar game chimes when the multiplier goes up. The choice lasts for the visit only. Only one music source plays at a time; a record keeps playing in a hidden tab.

## How it works

| Piece | Where | What it does |
| --- | --- | --- |
| The room | `tools/room-site/room.src.js` (built to `assets/js/room.js`) | Loads `assets/models/room.glb` (or `room-mobile.glb` on phones) and the KTX2 lightmaps. It mixes the four lighting layers (night, lamps, desk lamp, daylight) and runs the camera. The canvas is fixed behind the page. |
| The film | `<section id="film">` in `index.html` | An empty, tall scroll track. `p` is how far through it you are (0 to 1). |
| Overlays | `.layers` in `index.html` | Fixed copy. Each `.fx` fades in at `data-in` and out at `data-out` (values of `p`). |
| Hotspots | `.spot[data-spot]` | Dots pinned to objects (`spot_*` empties in the model). Clicking one opens the drawer and counts toward "found". |
| Drawer text | `DETAIL` in `assets/js/site.js` | What each object says. Most of it is lifted from the detail sections lower on the page, so edit the text there. |
| Details | `.after` in `index.html` | Experience (one paper card per role), projects, skills (a sphere of tags you can turn; on a phone a plain list of 44 px tags), about and contact. They slide up over the dimmed room. |

- **The pet on the bed:** Osiris, a grey short-haired cat with green eyes, sleeps curled up on the bed facing you (every animal turns its face towards the doorway, where a visit starts, and the bed stop; never the window): breathing, now and then an ear twitch or the tip of his tail (with reduced motion, only a slow breath). Pointing at him (or at his tag) wakes him: he lifts his head, opens his eyes, blinks, and settles back when you move away. He is not a hotspot (the found total doesn't count him) and doesn't block walking.
  - Over him a cream tag reads "My cat: Osiris", with a 44 px pencil ("Rename your pet"): type a name of up to 20 letters, numbers, spaces, hyphens and apostrophes; Enter or clicking away saves, Esc cancels, an empty name puts the last one back. "Click to change pets!" ("Tap…" on a touch screen) sits under it. The tag follows the chips' rules (never on another chip, a dot or the tour's card) and hides while a drawer, a toy or the picker is open.
  - Clicking the pet or that line opens the picker, styled like the guitar's menu: the room dims and the camera looks at the pet, who wakes and looks at you. Tabs Cat · Dog · Chameleon · Snake · Hamster, then that animal's options (age, coat, colour swatches with names, pattern), all shown live; "Back to Osiris" and "Done". The name stays when you change animal. Tab, the arrow keys within a group, Enter and Esc work (Esc in the name box cancels the edit first). On a phone it is a bottom sheet with the pet above it.
  - Each animal is its own small model in `assets/models/pets/` (one per species and age, and per coat for dogs; 170–225 KB each), downloaded the first time it is chosen (with a spinner). The service worker keeps one only after it has been loaded once. Choices last for the visit only. With the site's sound on, a new cat purrs, a dog sighs and a hamster squeaks.

## Things you will want to edit

- **Tour path:** `CAM` in `room.src.js`. Each row is `[p, where you stand, what you look at]`. `STOPS` are the values of `p` that the nav, dots and chevron jump to.
- **Walking feel:**
  - In `room.src.js`: `WALK_SPEED`, `TURN_SPEED`, `PITCH_SPEED` (the up/down arrows), `BODY` (how close you can get to furniture) and `FOLLOW`.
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
- **The pets:** colours, patterns, eye colours and labels are `SPECIES` in `tools/room-site/play/pets-core.js` (sources in `docs/pets-research.md`); where the pet lies is `BED` at the top of `play/pets.js`, and `FACE` is the point every pet turns its face to (between the doorway and the bed stop). The models are made by script in Blender: `tools/room-build/pets_build.py` and `pets_species.py`, run headless with `pets_run.py` (it saves `art-source/pets.blend`), then `node tools/room-build/pets_compress.mjs <raw.glb> <out.glb>`; bump `MODEL_V` in `pets.js` when a model changes.

## Fallbacks and performance

- **No WebGL or no JavaScript:** the overlays become a normal stacked page over a still of the room (`assets/images/room-still*.webp`), and every detail is still reachable. Without JavaScript a `<noscript>` note says so and links to each section, and every section is laid out flat (all four projects, every leadership card, every skill).
- **Loading:** the still of the room shows at once (portrait version on tall screens), with "Switching on the lights" and a bar that counts real bytes of the first view: the model and the night lightmaps (the first view is always lit as night, whatever the time). The lamp and daylight layers come afterwards, when the browser is idle, and each lamp fades on as its light arrives. The closet's lightmaps load only when you come to the closet. Lightmaps are stored without mip levels (the room only ever reads full size), which keeps every file about a quarter smaller (`tools/room-build/lm-strip-mips.mjs`).
  - **Ready:** nothing informational shows until the bar has finished and the first view is on screen: the intro copy, the dock and walk buttons, the walk-mode note and toasts all wait on one signal (`whenReady` in `site.js`, the `is-ready` class on `<html>`). Without WebGL, or held on the still, the page is ready at once; pressing "Load the 3D room" makes it wait for that load. If the bar stops moving for 30 seconds the page is shown anyway.
- **Save-Data or a very slow connection** (2G, or 3G under 0.7 Mbit/s): the page stays on the still with a "Load the 3D room" button, and everything else works. `?hold` forces this, `?room=load` skips it.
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

Then open http://localhost:8000.

**On your own phone** (same Wi-Fi as the computer): run `python -m http.server 8000 --bind 0.0.0.0` in the repository folder, find the computer's address (`ipconfig` on Windows, the "IPv4 Address", e.g. 192.168.1.23) and open `http://192.168.1.23:8000` on the phone. Windows may ask to allow Python through the firewall the first time (allow it on private networks).

**Checks** (from `tools/room-build`, with the site served by `node bench/serve.mjs 8800 [--lan]`): `node bench/records-check.mjs <url> [shotsDir] [--phone|--small|--land] [--calm] [--keys] [--smoke | --only=a,b]` (the whole record player flow, the pill, the ? card and the first-walk note, with mouse, touch or keys only; `--smoke` runs the core of it in about a minute while you work, `--only=tonearm,guitar` just those sections; run it all before a push), `node bench/exit-check.mjs <url>` (opening and closing every toy many times: listeners, memory, frame time and everything put back), `node bench/mf-check.mjs <url>` (joystick, look direction, arrows, chips, guitar menu and colour modes, cube speed), `node bench/mf-phone.mjs <url>` (tap targets, overlaps, text size and horizontal scroll at 360×740, 390×844 and landscape), `node bench/mf-contrast.mjs <url>` (text contrast from getComputedStyle), `node bench/lag.mjs new=<url> [old=<url>] [--dev=desktop,phone]` (where the time goes while touring, walking, standing by the cube, scrolling the details and at dusk: frame rate, slow frames and main-thread time, on desktop and on a phone with a 4x slower CPU), `node bench/walk20.mjs <url> [--dev=desktop,mid]` (frame times over a 20-second walk: average, p95, the worst frame and frames over 33 ms, on desktop and a mid-range phone profile with a 4x slower CPU), `node bench/css-same.mjs <url> <old.css> <new.css>` (a CSS clean-up changes nothing: compares every element's computed style in each state, on desktop, tablet, phone and landscape). The scripts share `bench/lib.mjs` (starting Edge, the screen sizes, catching console errors, waiting for the room, PASS/FAIL lines, and a `click()` that only hits what is on screen, so a hidden copy of a button is never picked); a new check starts from it. Unit tests: `npm test` in `tools/room-site`. GitHub runs them on every push and pull request (`.github/workflows/check.yml`), rebuilds, and fails if the committed `assets/js` files differ from what the sources build, so always commit the rebuilt files; it never deploys (Pages publishes straight from `main`). `test/fake-audio.mjs` is a stand-in Web Audio that keeps the browser's automation rules and tells each gain's value at any moment, for testing sound code. Old page addresses (`experience.html`, `projects.html` and so on) redirect into the single page (`resume.html` opens the résumé).

`sitemap.xml` lists the page for search engines (update its `lastmod` when the content changes, and submit it once in Google Search Console). `404.html` ("Wrong room.") is what GitHub Pages shows for any address that does not exist; its links are absolute (`/PersonalWebsite/...`) because it can be served at any depth.

## Privacy

There are no cookies and nothing is stored in the browser: the found counter, game scores, settings and the sound switch all live in memory and are gone when you leave.

Visit counting with [GoatCounter](https://www.goatcounter.com/) is built in but **off**. To switch it on, set `var GOATCOUNTER = ''` at the top of `assets/js/site.js` to your GoatCounter code (for `https://<code>.goatcounter.com`). When on, it loads `gc.zgo.at/count.js` asynchronously, never counts localhost or `?debug`, and does nothing for visitors with Do Not Track switched on. GoatCounter keeps no personal data and sets no cookies. Besides page views it counts a few events: walk mode entered, résumé opened, résumé PDF downloaded, everything found, a guitar song started, a record played, a new pet chosen ("Pet changed: cat": the species only, never its name), and clicks on the email, LinkedIn and GitHub links. A pet's name is never sent or stored anywhere.

### The time outside

The sky, the light through the window and the street all follow a clock. It starts at the visitor's own local time, and a whole day passes every `DAY_LEN` seconds (six minutes); change that number in `room.src.js`. From the browser console, `Room.time(18.5)` pins it to an hour and `Room.time(null)` lets it run again.
