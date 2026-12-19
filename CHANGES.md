# Changes on daynight-small since `before-daynight-small`

"Undo change" resets daynight-small to tag `before-daynight-small` (room.js `?v=238`, site.css `?v=224`). Now room.js
`?v=239`, site.css `?v=225`.

## S1. The day/night switch kept quiet until the window is open

- In the room the switch is smaller and fainter: the track at 68% (about 71 x 24 px), a little see-through (72%, full on
  hover), its knob with the sun or moon only, no Day / Night label, a lighter shadow. It is still 76 x 44 px to press.
- With the window's green dot open (its "Out the window" drawer) it grows to full size (104 x 44, with its label) and stays
  on the glass beside the drawer, never under it; it hid while the drawer was open before. Closing the drawer makes it
  small again. With the keyboard on it (Tab), it is full size too.
- daynight-check: 18 checks (small in the room; full size with the window's dot open, clear of the drawer, and it flips
  there; small again once closed).

# Changes on lighting since `before-lighting`

"Undo change" resets lighting to tag `before-lighting` (room.js `?v=237`, play modules `?v=10`). Now room.js `?v=238`,
play modules `?v=11`; site.css unchanged. Based on the research report `tmp/reports/Lighting dynamic objects in baked
rooms.md` (not committed): the cheap, high-value steps from it.

## G1. Sunlight through the window

- A sun patch: each pixel of the baked room checks whether a ray towards the sun leaves through a window pane (x 3.84-4.53
  and 4.57-5.26, y 1.35-2.50) without passing the headboard, the mattress or the nightstand, and if so adds the sun's light
  (`mrSun` in `room.src.js`). Its edge blurs with the distance to the window, as the sun's 0.53 degrees make it
  (~0.0093 x the distance). It moves with the time of day: the morning sun from the right lands on the mattress and the
  floor by the desk, noon on the mattress under the window, the afternoon on the right of the duvet and the closet wall.
  No shadow map, no extra pass, nothing re-mixed; the room draws as before when nothing moves.
- The room's meshes carry no normals (to keep the download small), so the facing comes from the pixel's neighbours; the
  pillows by the headboard are left out (their low-poly wrinkles would light in blocks).
- The sun's colour follows its height: ~2200 K at the horizon, ~5600 K high (Kelvin -> RGB: Tanner Helland's fit, as in
  three.js ColorUtils.setKelvin). `?sun=0` turns the patch off, `?sun=<n>` sets its strength (default 8).
- At golden hour the daylight that comes in warms (towards 3400 K, at most 45%); at midday it is the bake's own colour.

## G2. The pet and the cube lit by the room's light

- `ctx.lightAt(P)` (room): which way the light comes from at a point and its colour, from the same weights as the
  lightmaps: the window's cool skylight by day (7000 K), the sun when it falls on the point, the lamps' warm light at
  night (2700 K), the desk lamp (3000 K) and a little moonlight. Colours are tints (60% towards white); brightness stays
  `ctx.light()`, 45% more where the sun falls.
- The cat's key light now comes from the window by day and from the lamps at night (it was one fixed warm direction), its
  fill is cooler from above by day, and its contact shadow follows the light: wider and fainter under the window's broad
  skylight, darker and tighter under the lamps, leaning a few cm away from the light (more in the sun).
- The Rubik's cube's warm matcap is cooled towards the window's light by day, and brighter in the sun.

# Changes on daynight since `before-daynight`

"Undo change" resets daynight to tag `before-daynight` (room.js `?v=236`, site.css `?v=223`). Now room.js `?v=237`,
site.css `?v=224`; play modules unchanged.

## D1. A day/night switch on the window

- A sliding switch on the window's glass (lower middle first, under the window's dot): Day with a sun on a cream track,
  Night with a moon on a dark one, the amber outline of the chips. A real button (`role="switch"`, "Daytime outside",
  `aria-checked` = daytime), 104 x 44 px, Tab reaches it while it shows; Space and Enter flip it.
- Flipping it moves the time outside forward to midday (12:30) or late evening (22:00), through the sunrise or the
  sunset, eased over ~2.5-3 s (at once with reduced motion), then holds it there: the day no longer passes on its own.
  The room draws every frame while it moves. Remembered for the visit (sessionStorage `mr-daynight`). `Room.daylight()`
  reads it, `Room.daylight(true/false)` flips it.
- It shows like the chips (not on the landing page, while playing, dimmed, with a drawer or dialog open) when the window
  is on screen, and moves along the glass (the other pane, higher up) rather than sit on a chip, a dot, the pet tag, Try me
  or a panel; Try me keeps off it too.
- Fixed on the way: the room measured the pet tag by its anchor box, not its chip and hint, so Try me could sit on the
  tag; both now keep off the tag's real box.
- New `bench/daynight-check.mjs`: 14/14 desktop and phone. tryme-check 21/21 and 21/21, landing-check 18/18 and 17/17,
  pets-check 41/41 and 39/39, play-check 44/44 and 44/44, clickthrough 128/128, npm test 65/65.

# Changes on tryme-anywhere since `before-tryme-anywhere`

"Undo change" resets tryme-anywhere to tag `before-tryme-anywhere` (room.js `?v=235`, site.css `?v=222`). Now room.js
`?v=236`, site.css `?v=223`; play modules unchanged.

## T1. Try me from anywhere in the room

- Try me shows whenever its toy is on screen, at any distance and behind furniture too, in the tour and while walking (the
  reach limit and the in-sight test are gone, and with them the GPU occlusion query from L2).
- It goes as soon as that toy's "Click to play" chip shows (walking, near it), instead of sitting above the chip; it comes
  back when you walk away, until the toy has been played this visit.
- So it can keep clear of dots, chips, the pet tag and panels from far away (a far toy is small, often with a dot just
  above it): at each height it tries straight above and slid sideways, then steps up; lifted, a thin amber stem runs from
  the arrow down to the toy (up to 120 px). With no room above it goes under the toy with the arrow pointing up
  (`.tryme.is-below`), and hides only if that is taken too.
- tryme-check: 21/21 desktop and phone (far views at 4.2 m from each toy, the bed between you and the record player, the
  chip taking over near each toy). landing-check 18/18 and 17/17, play-check 44/44 and 44/44, pets-check 41/41 and 39/39,
  mf-check all pass, npm test 65/65, clickthrough 128/128. Screenshots in `tmp/tryme-anywhere/`.

# Changes on landing-tryme since `before-landing-tryme`

"Undo change" resets landing-tryme to tag `before-landing-tryme` (the shipped site before this: room.js `?v=234`,
site.css `?v=221`, play modules `?v=9`). Everything here is an addition; nothing was removed. room.js `?v=235`, site.css
`?v=222`, play modules `?v=10`. Screenshots are in `tmp/landing-tryme/` (not committed).

## L1. The landing page

The first view (tour stop 0, before the first scroll moves the camera, not walking) is a landing page: nothing in the room
can be seen as clickable, clicked or reached with Tab. One function decides it (`setLanding` in `room.src.js`) and
`html.is-landing` and `Room.landing()` give everyone the same answer (a `room:landing` event says when it changes). While
it holds, `canUse` refuses every object (no glow, click, Enter or pointer cursor), the dots are hidden and `aria-hidden`,
and the play chips, the pet tag and its hint, the pinboard cards and Try me are hidden. One scroll step, or Walk around
or W, ends it and they fade in (instantly with reduced motion). Scrolling back to the very top brings it back. The found
counter, the reward, the first-walk note and the no-JavaScript fallback are unchanged. On the landing page Tab goes from
the found counter to Walk around, Sound and the tour's step dots, never into the room.

## L2. Try me

A cream "Try me" pill (Inter 700, 14 px, the chips' cream with an amber border) with an amber arrow points down at the
cube, the guitar and the record player. It floats 6 px over 2.4 s (still with reduced motion) and is 0.8-1x its size by
distance. It shows in the tour and while walking when the toy is on screen, within reach (6.5 m in the tour, the use range
+ 15 cm walking) and in sight; never on the landing page, while playing, dimmed or with a drawer open. It is a hint only
(`pointer-events: none`, `aria-hidden`), and goes for the rest of the visit once that toy has been played (sessionStorage;
if storage fails it keeps showing). Three elements, moved with transforms, written only when something changes.

- **In sight** is the GPU's answer. Right after the frame the toy's meshes are drawn again with the frame's depth
  (LessEqual, no colour or depth writes) inside an occlusion query, read a frame or two later. The furniture boxes the dots
  use were too coarse for this: the desk chair's and the bed's 1.2 m boxes hid the cube at the desk stop and the record
  player at the bed stop, both in plain view. Without WebGL 2 the boxes are used.
- **Never on top of anything:** it sits above its own toy's "Click to play" chip and keeps off the other chips, the dots,
  the pet tag, the page's panels and the other labels. First the pill slides sideways (the arrow stays over the toy), then
  it steps up; pushed more than ~48 px above its toy it waits instead of pointing at the wrong thing. On a phone at the
  desk stop the cube sits under the lamp's dot, so the pill slides to the right of it.
- Where it shows: the cube at the desk stop (desktop and phone), the record player at the bed stop (desktop), and all
  three when you walk up to them. The guitar is not within reach of any tour stop. On a phone the record player is out of
  view at the bed stop.

## L3. The cube turns slower, with a Turn speed setting

| | before | after (Slow, the default) |
|---|---|---|
| one face turn | 0.5 s | 0.85 s (measured 0.88 s, desktop and phone) |
| queued turns, the floor | 0.3 s | 0.55 s |
| queued turns, the step down per waiting move | 0.25 s | 0.18 s |
| a half turn (U2) | the same as a quarter | 1.5x a quarter |
| scramble, reduced motion | 0.15 s, 0.06 s | unchanged |

"Turn speed" in the cube panel, above the buttons: Slow 0.85 s, Normal 0.6 s, Fast 0.4 s (measured 0.44 s). 44 px
buttons, labelled, `aria-pressed`, remembered in localStorage (`mr-cube-speed`). The queue's floor scales with the choice.
`easeTurn` is kept; no move is ever part-turned or skipped (a unit test runs a mixed-frame-rate queue at all three
speeds); the move counter, timer and solved state are unchanged.

## L4. The pet tag, about 80% of its size

| | before | after |
|---|---|---|
| name text | 0.9rem (14.4 px) | 0.78rem (12.5 px) |
| chip height (visible) | 48 px | 38 px |
| chip width, longest name (20 characters) | 298 px | 260 px |
| left padding, border | 16 px, 2 px | 13 px, 1.5 px |
| pencil icon / its hit area | 18 px / 44x44 | 15 px / 44x44 |
| hint text / pill / hit area | 0.84rem / 44 px / 44 px | 0.74rem (11.8 px) / 32 px / 44 px |
| rename field | 0.9rem, 13ch, 32 px | 0.78rem, 12ch, 28 px |
| place | | 8 px closer to the pet, above its head |

Colours, fonts, focus rings, labels and the rename flow are unchanged. One fix: while you type a name, and after Enter
(focus stays in the tag), the tag was not slid in from the screen's edge, so a long name ran past the right edge on a phone
(before: right edge at 446 px on a 390 px screen; after: 380 px). With a 260 px chip it fits a 360 px screen with 50 px to
spare. At 360x740 the bed stop's note covers the cat, so the tag hides there (as before).

## Checks

landing-check 18/18 desktop, 17/17 phone. tryme-check 19/19 desktop, 19/19 phone. pets-check 41/41 desktop, 39/39 phone.
play-check 44/44 desktop and phone. mf-check passes (its cube turn now expects ~850 ms). `npm test` 65/65. clickthrough
128/128 (desktop, phone, small, landscape; 1 run). mf-phone: identical to before (no new overlaps or small targets).
a11y-audit: the same axe results, contrast and targets as before. color-audit: no change (Try me is #14110e on #f7efe2,
17:1). Already failing before this round, the same with and without it: sections-check at 390x844 (a project is 1.21-1.45
screens, About plus a card 1.69), and sw-check's "repeat visit: the model and lightmaps from the worker" on this local
server.

# Changes on closet-cloth since `before-closet-cloth`

"Undo change" resets closet-cloth to tag `before-closet-cloth` (the shipped room before this, `?v=11`).

## C1. The closet's clothes hang as cloth

The eight garments on the closet rail (denim jacket, bomber, hoodie, knit, tee, two oxford shirts, chinos) were simulated as
cloth in Blender. Each is pinned along the shoulder line where its hanger holds it, with gravity and self-collision on. Its
small parts (plackets, zips, pockets, cords, buttons) follow the cloth, so nothing comes adrift. Only vertex positions moved:
the faces, both UV layouts and the materials are unchanged. Garments moved at most 4.4 cm (the denim jacket's hem), and
about 1 mm on average. The duvet dip from the skills-round proposal was left out, because pets lie on top of the bed.

Only the `closet` light group was re-baked (all four layers, the same sizes and samples as `bake_all.py`). The other 14 groups
keep the lightmaps that are live now, byte for byte. The new closet light scales are within 5% of the old ones.

| | before (`?v=11`) | after (`?v=12`) |
|---|---|---|
| room.glb / room-mobile.glb | 8.17 MB / 4.80 MB | 8.19 MB / 4.83 MB |
| closet lightmaps, desktop / phone | 524 KB / 211 KB | 525 KB / 210 KB |
| closet_interior triangles | 29,814 | 33,950 (+4,136) |
| doors open, desktop: frame time, draw calls, triangles in view | 16.65 ms, 25, 95,092 | 16.65 ms, 25, 99,228 |
| draw calls in room.glb | 156 | 156 |

The closet still lazy-loads: its lightmaps are not in the first download and load when you walk up to it.

Checks: closet-check 7/7 desktop (before and after) and 7/7 phone, play-check 40/40, pets-check 41/41, exit-check 8/8,
`npm test` 63/63. Screenshots, night and day (the wide view, the rail, the left of the rail, the shelf, the floor and the
shoes), in `tmp/closet-cloth/closet-*-{before,after}-desk.png`.

Pipeline: `NAME=cloth_closet LMGROUPS=closet bash tools/room-build/run_proposal.sh all`. The copy is
`art-source/proposals/mayne-room_cloth_closet_bake.blend`, and its bake folder is `art-source/bake_proposal_cloth_closet/`.
Two fixes in the runner:
- the light-group variable was `GROUPS`, which bash reserves (the group IDs of the user), so it is now `LMGROUPS`;
- the copy's name must end in `_bake.blend`, because `export_room.py` saves its merged copy as `*_export.blend` by replacing
  that ending, and otherwise it wrote over the copy itself.

Only the closet's lightmaps, their manifest entries and the two room models were copied into `assets/models/`. `MV` is now `?v=12`.

# Changes on skills-round since `before-skills`

Made on top of tag `before-skills`, with the skills listed in `tools/SKILLS.md`. "Undo change" resets skills-round to that
tag (and restores `art-source/mayne-room.before-skills.blend`). Everything here is an addition or a change you can't see;
nothing that exists was removed or replaced. Changes that would replace something are proposals only (see the end).
Measurements are in `tmp/skills-before/` and `tmp/skills-after/` (not committed). Before and after were run on the same
local server (127.0.0.1) back to back.

## Numbers

| | before | after |
|---|---|---|
| Bytes before the first frame, desktop | 10.03 MB (lightmaps 2.035) | 9.42 MB (lightmaps 1.485) |
| Bytes before the first frame, phone | 5.30 MB (lightmaps 0.748) | 5.13 MB (lightmaps 0.585) |
| All lightmaps on disk (116 files) | 10.35 MB | 7.74 MB |
| Walk, mid-range phone profile (4x slower CPU), 20 s | 38.0 fps, 449 frames over 33 ms, worst 83 ms | 40.7 fps, 394 over 33 ms, worst 83 ms |
| Walk, desktop | 60 fps, 0 over 33 ms | 60 fps, 0 over 33 ms |
| Draw calls / triangles (room.glb) | 156 / 253,979 | unchanged |
| Lighthouse mobile (perf / a11y / bp / seo) | 38-41 / 100 / 100 / 100 | 38 / 100 / 100 / 100 |
| Lighthouse desktop | 39 (local), 88 (live) | 43 (local) |

Lighthouse's performance score moves 3-5 points between identical runs here, so it is unchanged within noise. The 2 s
"first interactive view on 4G" target is not reachable while the room needs 5-9 MB of 3D before its first frame; the
page itself (text, nav, the still image) is up in about 1.2-2.5 s on Lighthouse's slow-4G phone.

## S1. Lightmaps without mip levels (threejs-asset-pipeline skill)

The site only ever samples level 0 of a lightmap (`loadLM`: linear filter, no mipmaps), but every KTX2 file carried a full
mip chain. `tools/room-build/lm-strip-mips.mjs` drops the unused levels in place and checks that level 0 is byte-for-byte
the same; `compress.mjs` no longer makes them for lightmaps. 25% smaller, the same picture (still-diff: only the clock's
second hand differs). Model and lightmaps `?v=11`.

## S2. Walking: no whole-page query every frame (threejs-performance skill)

A CPU profile while walking showed ~18% of the main thread in one `querySelectorAll` (the boxes the dots must not sit on),
run every frame. The candidate elements are now found once (again only when the page's elements change) and each frame
checks their live state, giving exactly the same boxes. `room.js?v=230`.

## S3. Sounds where there were none (game-audio skill)

Off by default and only through the existing Sound button. One shared AudioContext, made on the first sound after a tap,
never while sound is off. New, synthesized (no files): a soft click per cube turn (not while scrambling), the pinboard
drawer opening and closing, a tick when picking a pet, a purr when Osiris is clicked, and a chime when the guitar's
multiplier goes up. `tools/room-site/lib/sfx.js`, `test/sfx.test.mjs` (sound off makes no context; every sound stops
itself; peak level .08 or less). Existing sounds (door creak, record thump and crackle, guitar hit and miss) unchanged.

## S4. Search and sharing (seo-schema skill, audit only)

`og:site_name`, `og:locale`, a `robots.txt`, the sitemap's date, and a description on the 404 page. No JSON-LD was added.
seo-schema recommends one `@graph` with WebSite, ProfilePage (whose main entity would be a Person), an ImageObject for
`og-room.jpg`, and optionally SoftwareSourceCode. The Person part was left out as asked. Note: crawlers read
`robots.txt` only at the host root (`mmur2x.github.io/robots.txt`, the other repo); this one documents intent.

## S5. CI (github-ci skill)

`.github/workflows/check.yml`: on every push and pull request, `npm ci`, `npm test` and `npm run build` in
`tools/room-site`, then it fails if the committed build output differs from the fresh build. No deploy step, read-only
token, actions pinned by commit. First run passed.

## S6. Checks

- `qa/export-check.mjs` (export-pipeline skill): a new room GLB against the current one (names, scales, positions, stray
  empties, triangles within 10%, no new inside-out parts).
- `bench/walk20.mjs`: the 20-second walk frame-time sample (desktop and mid-range phone profiles).
- `qa/sw-check.mjs` had `?v=7` written in, so its update checks had stopped running; it now reads the current version
  (17 of 17 pass).
- All on this branch: npm test 63 of 63, clickthrough 64/64, play-check 40/40, records-check 55/55, exit-check 8/8,
  pets-check 41/41, sw-check 17/17, mf-phone same as before, a11y and colour audits same as before.

## S7. The pets' eyes, and the pets on top of the bed

**Eyes.** No pet's eyes could be seen, for three reasons, all fixed in the model builder (`tools/room-build/pets_build.py`,
`pets_species.py`) and its compressor:
- the eyeballs (and the round ears of the dogs and hamster) were wound inside out, so the browser culled their outsides;
- every eyeball sat wholly inside the head: the body is metaballs scaled up 1.45x, and the eyes were placed from the unscaled
  head radius. Each eye is now moved out along its own direction until its front stands out of the finished skin
  (`seat_pieces`), and the skin round each eye moves with the head, as the eye does (it slid over them when the head turned);
- `prune()` in `pets_compress.mjs` dropped the eyes' texture coordinates (their material has no texture in the file), so the
  iris picture never showed: `prune({ keepAttributes: true })`.

Per animal (web research, sources in the report): a **cat**'s eyes face forward (converging orbits, wide binocular overlap),
large for the skull and about one eye's width apart; a kitten's are larger still for its head. A **dog**'s are set wider and
face more to the sides (orbit axes about 60 degrees apart in a medium skull, so about 30 degrees each side); a puppy's a little
more forward. A **hamster**'s are on the sides of the head and bulge from shallow orbits. **Snakes**' are on the sides under
the brow, with no lids; corn snakes have a round pupil in an orange-red iris, pythons a vertical pupil (the ball python now has
one). **Chameleons**' sit on turrets with a pinhole pupil. The lower lid opens further (36 degrees), clear of the iris.

**On the bed.** At a fixed height, parts of every animal sank up to 4 cm into the duvet's folds (measured: cat 40 mm, dogs
37-40, snake 42, hamster 20). `pets.js` now sets each pet's lowest vertices against the bed's surface straight below them and
lifts it just clear (3 mm, which covers breathing); the contact shadow sits at the bed's typical height under it. After:
nothing below the surface for any of the nine models, the lowest points 1.6-7 mm above it. Models `?v=3`, play modules `?v=7`.

**Check.** `node bench/pets-look.mjs <url> <out-dir> [tag]`: every model awake, three face renders each, and how far any
part is under the bed.

## S8. No joystick on a desktop

The on-screen walking stick (and the rest of the touch layout) appeared on desktops and laptops that also have a touchscreen:
the rule was "no hover *or* a coarse pointer", and a touchscreen PC's main pointer is coarse. The touch layout is now for
touch-only devices (phones, tablets): a coarse pointer and *no* input that can hover. Chromium reports `any-hover: none` as
soon as any one input can't hover, so the test is "not `any-hover: hover`" (nested `@media` in CSS; two `matchMedia` calls in
the scripts). Applied the same way everywhere the site tells touch from mouse: the stick, the walk bar's tips, "Tap"/"Click"
on the chips, the help button size, the controls card's key list, and the cube, guitar, records and pet panels. So a
touchscreen PC keeps its keyboard hints and says "Click". New check: `bench/mf-check.mjs --only=desktopStick` (a mouse PC,
and a touchscreen PC made with Blink's pointer settings: no stick while walking); the phone still shows it. `site.css?v=219`,
`room.js?v=232`, play `?v=8`.

## S9. The walking stick by kind of device, not by media query

**Cause.** S8 was live (`site.css?v=219`, `room.js?v=232`) and the service worker was not in the way (CSS and JS are network
first, it skips waiting and claims open pages). The media query itself can't tell a touchscreen PC from a tablet: Chrome on a
Windows touchscreen PC can report a coarse pointer and no hover at all (it may not count a touchpad as a hovering pointer),
which is exactly what a tablet reports, so the stick and "Tap" still showed there.

**Fix.** `index.html`'s first script, before the first paint, decides once whether this is a phone or tablet: client hints say
mobile, or the user agent says Android, iPhone, iPod or iPad, or it is iPadOS (a Mac user agent with touch points). It sets
`html.is-handheld` and `window.__handheld`; `?stick=1` / `?stick=0` force it for checks. Every touch-only rule in `site.css`
(the stick, the walk bar's touch tips, the dock, `.for-touch` / `.for-pointer`, the walk-note arrows, the bigger chips, the 44 px
help button, the controls card's keys) and the cube's and guitar's touch-only CSS hang off `.is-handheld`; the default is the PC
layout. The "Tap"/"Click" chips, the pet tag's hint and the games' touch wording read `window.__handheld`. Per-event handling is
unchanged: on a touchscreen PC a finger still drags to look, taps objects and dots, and plays the cube, guitar, records and pets
(the guitar's tap pads still follow `pointer: coarse`); walking there is by keys. Layout by width, reduced motion and the 44 px
`pointer: coarse` sizes stay media queries. `site.css?v=220`, `room.js?v=233`, play `?v=9`.

**Check.** `bench/mf-check.mjs --only=desktopStick`, eight profiles walking (screens in `tmp/stick-fix/`): Windows with a mouse,
a Windows touchscreen laptop and a ChromeOS touchscreen (both emulated as a coarse pointer with no hover), a Mac: no stick,
"Click"; Pixel 7, iPhone 14, an iPad with its Mac user agent, an Android tablet: the stick, "Tap". The phone layout is unchanged
(`mf-phone` before and after: identical).

## S10. Projects, About & Leadership, and finding your way (frontend-design, a11y, web-quality skills)

Branch `projects-nav`, from tag `before-projects-nav`. Additions and rearrangements only: no text was removed or reworded,
and everything now folded away or cut short is in the approval list at the end of this section. Measured with
`bench/sections-check.mjs --measure` on the same local server, before (the tag, served from a worktree) and after, back to back:
`tmp/projects-nav/before/` and `tmp/projects-nav/after/` (screens and `report.md`, not committed).

| One whole project, chooser to Previous/Next (screen heights, projects 1-4) | before | after |
|---|---|---|
| 1920 x 1080 | 0.79 / 0.62 / 1.06 / 0.49 | 0.66 / 0.67 / 0.86 / 0.52 |
| 1440 x 900 | 0.95 / 0.74 / 1.27 / 0.59 | 0.79 / 0.79 / 1.03 / 0.61 |
| 1280 x 800 | 1.07 / 0.83 / 1.42 / 0.66 | 0.84 / 0.76 / 1.15 / 0.56 |
| 1024 x 768 | 1.07 / 0.92 / 1.31 / 0.81 | 1.06 / 1.06 / 1.17 / 0.86 |
| 768 x 1024 | 1.19 / 1.13 / 1.38 / 0.94 | 0.97 / 0.97 / 1.04 / 0.79 |
| 390 x 844 | 1.89 / 1.61 / 2.22 / 1.33 | 1.21 / 1.21 / 1.45 / 0.97 |
| 360 x 780 | 2.13 / 1.88 / 2.53 / 1.46 | 1.31 / 1.35 / 1.57 / 1.02 |

About + one leadership card: 1.80 -> 1.69 screens at 390 x 844, 2.01 -> 1.92 at 360 x 780; on desktop it grew from 0.85 to
1.00 at 1440 x 900 (the new index list beside the deck) and still fits one screen. Controls hidden under the nav, the dock,
the arrow button or the social icons when tabbed to: 2-9 per size before, 0 after; the page's last lines under the dock:
1-4 before, 0 after. The nav behind passing headings: 94% opaque before, 97% after. Empty columns: the 256 px beside
Experience and the 400 x 800 px beside Contact are filled (wide screens); Skills keeps the space around its sphere.

**Projects.** One screenshot control for all four projects, 14 px under the photo and centred on it: 44 px arrows, dots (the
current one an amber pill), a caption of two lines at most in a box of fixed height (nothing below it jumps), and a row of
thumbnails (64 px, 48 px on phones; lazy; the current one ringed in amber; each named by its screenshot's alt text). Left and
right arrow keys, a swipe on the photo (vertical scrolling untouched), and a polite announcement ("Screenshot 2 of 5: ...");
with reduced motion the picture just swaps. The QR Code Generator shows its "Scan me" line instead. The old per-project
`.screens` strips are gone (their pictures and captions are the control's); the Crypto app's "Sample screens" note stays.
The buttons read "Previous Project" / "Next Project" with "3 / 4" between them, and the visible text is the accessible name
(also "Previous card" / "Next card" on the deck); under 480 px the count moves above the buttons rather than shortening them.
1025 px and up: the chooser, the photo and the buttons stay in view (CSS sticky, under the nav) while the text column
scrolls, and the photo's height follows the screen (340-470 px).

**About & Leadership.** The MLT, Juniper, SEO and Grow with Google cards are bullet lists, in the words given. An index of the
six cards (01-06, short name, dates) sits beside the deck from 1100 px and as a row of chips above it on smaller screens; the
current one is marked (`aria-current`), and arrow keys, Home and End move along it. Each card takes one string-light colour
(01 amber, 02 rose, 03 teal, 04 violet, 05 green, 06 amber): a 4 px bar on its left, a soft gradient numeral, the role as a
pill, a tint on its index row, a warm glow behind the card in front and a slight lean on hover and focus (none with reduced
motion). Light and dark tones for each are tokens (`--acc-*`), all AA on the card, the pill and the row
(`qa/color-audit.mjs`; the lowest is 4.67:1, amber on its light pill). The location, role and school facts are small cards with
a pin, a briefcase and an award icon, and LinkedIn is a 44 px amber-outline button. A swipe on the card turns it on touch.

**No overlaps.** Every fixed control has a lane: `scroll-padding` above (the nav) and below (the dock) so a focused control or
a link's target never lands under them, the page's end padded clear of the dock, the arrow button moved to the bottom right on
the detail pages (on phones, into the dock's row), the social icons hidden there below 1340 px (they would cover the text),
and the nav made solid (97%) over the detail pages.

**Phones (980 px and less).** Projects in the order chooser (a sticky row of chips: each project's name; its year and kind are
still read out), photo, control, title, details, stack, Previous/Next. A project's bullet list folds into "More details" (open
by default without JS and on wider screens), as do each role's points after the first and its tools. While a project is on
screen a 48 px bar at the bottom (plus the safe area) carries Previous Project / Next Project; the dock hides meanwhile (the
choice between lifting the bar above the dock and hiding the dock went to hiding it: the bar needs the full width for its two
labels) and comes back as soon as you scroll on. The bar hides in walk mode, with a drawer open and while playing. The menu
button shows where you are ("Projects · Homework Tracker"); the menu lists every role, project and leadership card under its
section, keeps focus inside while open, stops the page behind from scrolling, and returns focus to the button that opened it.

**Wide screens (1100 px and up).** Experience lists the roles' own titles, companies and dates beside the cards, sticky, the role
on screen marked; Contact puts the ways to reach me and the résumé buttons in a column beside the thanks.

All observers are IntersectionObserver (and one ResizeObserver for the sticky photo's height); there is no scroll handler.
New fixed elements hide in walk mode, with a drawer open and while playing. `site.css?v=221`, `site.js?v=217`.

**Checks.** sections-check (seven sizes): 75 of 77, the two misses are the phone targets in the approval list (items 8 and 9);
a11y-audit: no new axe findings (target-size findings 14 -> 1, the pet tag's pen, unchanged), contrast over the room as before;
color-audit: all pairs pass; css-same against the old stylesheet: differences only in the redesigned parts and the new nav and
bar; mf-check 95/95; mf-phone: no new small targets or small text, no sideways scroll (its two finds, a 26 px brand button and a
13 px caption, were fixed); sw-check 17/17; play-check 40/40 desk and 40/40 phone; nojs-check 20/20 (the two indexes, which
repeat the cards and need JS or a wide screen, are left out of its count); clickthrough 128/128 (one run); `npm test` 63/63.
Lighthouse, six phone runs each: performance 33-64 before (average 52), 36-65 after (average 55), accessibility, best
practices and SEO 100 throughout, layout shift 0; desktop median 66 -> 69. The stylesheet is 5.5 KB larger gzipped.

**Approval list** (nothing here is done beyond what is described; say which to keep, change or undo):

1. Screenshot captions are cut at two lines with an ellipsis. On desktop two are cut (Homework Tracker: "Class Calendar..." and
   "Checking work off..."); on phones ten are (the five Homework Tracker captions at four lines, five This Portfolio captions at
   three). Shorter captions would show whole; new wording would be yours to approve.
2. On phones the project chips show only the name; the year and kind are hidden visually (still read out).
3. On phones each project's bullet list is behind "More details".
4. On phones each role's points after the first, and its tools, are behind "More details".
5. On the phone detail pages the "Walk around" button is its icon only (the name is still read out).
6. Under 480 px the brand name is hidden while the "you are here" label shows (the house icon stays, 44 px).
7. On the detail pages below 1340 px the social icons (GitHub, LinkedIn, email) are hidden; the same links are in Contact.
8. "This Portfolio" is 1.45 screens at 390 x 844 (target ~1.2): moving the last sentences of its summary into "More details"
   would reach it.
9. About + a card is 1.69 screens at 390 x 844 (target ~1.5): putting the three facts into a "More details" would reach it.
10. The roles list beside Experience and the two-column Contact (wide screens) are new arrangements of existing text.
11. The deck's index uses short names ("NSBE", "MLT", "Juniper", "SEO", "Grow with Google", "Campus communities").

## Not applied

- The cloth-draped closet garments and the duvet dip: their light bake needs about an hour more of Blender at low priority,
  and the dip went against pets lying on top of the bed. Everything is kept in `art-source/proposals/`,
  `art-source/bake_proposal_cloth/` and `tools/room-build/run_proposal.sh` to finish later.
- `.nojekyll`: GitHub Pages would stop rendering `CHANGES.html` and `docs/*.html`; little gain.

# Changes on pets since `before-pets`

Made on top of tag `before-pets`. "Undo change" resets the pets branch to that tag (and restores
`art-source/backup_before-pets/mayne-room.blend`). Checks ran headless in Edge (`HEADLESS=1`, see `bench/lib.mjs`) against
the local test server on 127.0.0.1; screenshots are in `tmp/board/` and `tmp/pets/` and are not committed.

## P1. The pinboard is one object until it is opened

**Before.** The Projects board had five dots (the board, and one per pinned card), and each card counted as a spot of its
own: the found total was 23.

**Now.**
- Closed, the board has one dot and the cards can't be picked separately. Pointing at the board gives it the toys' grey
  glow (it is a "use" target, `board`, like the doors), and clicking the board or its dot opens the Projects overview.
- While that drawer is open (only then), the four cards are buttons of their own (`.boardcard` in `index.html`, straight after
  the drawer, so Tab goes from the drawer to the cards). Each is laid over its card every frame: its area runs to the middle
  of the gap towards the next card and 3 cm past the outer edges, never under 44 × 44 px, and never under the drawer.
  Pointing at one (or focusing it) lays a faint grey glow over that card only, with a pointer cursor; clicking it (or Enter)
  opens that project's page. A card behind furniture, off screen or under the drawer has no button.
- The overview tags projects you have opened "Viewed" (the same dark tag as the dots'), for this visit only.
- The camera stands a little closer while the drawer is open (on a phone the board sits higher, above a drawer cut to half
  the screen) and goes back when it closes; closing it hides the card buttons.
- The found counter counts the board once: **23 before, 19 now** (README updated).
- Works on the tour and while walking, with a mouse, touch and the keyboard.
- Fixed on the way: after clicking a button that stops its click (a chip, a card), moving the mouse could count as a drag
  until the next click, so nothing glowed on hover. A move with no button held is never a drag now.

**Files.** `tools/room-site/room.src.js` (the board as a use target, `buildCards`/`placeCards`, `Room.board`), `assets/js/site.js`
(`openDrawer`/`closeDrawer` tell the room, the card buttons, the "Viewed" tags), `index.html`, `assets/css/site.css`,
`tools/room-site/test/core.test.mjs`, `tools/room-build/bench/board-check.mjs` (new), `bench/play-check.mjs` (the board is a use target).

**Verify.** `node bench/board-check.mjs <url> tmp/board` (desktop, 24 checks) and `... --phone` (22 checks).

## P2. A pet on the bed: Osiris, and a picker for others

**Now.**
- **Osiris** sleeps curled up on the bed, towards the pillows, where the backpack doesn't hide him from the bed stop. Every animal turns on its own until its face points at `FACE`, between the doorway (where a visit starts) and the bed stop. It never faces the window: within 16–21° of both views, which the check measures. He is an adult grey short-haired male cat with green eyes, made and
  rigged in Blender by script.
  - The model has a short-coat detail texture and normal map (KTX2), with ambient occlusion baked into the vertex colours.
  - His clips are breathe, ear twitch, tail-tip flick, lift (head) and eyes (lids). He breathes all the time, and an ear or
    the tail tip moves every 4 to 12 seconds. With reduced motion there is only a slower, shallower breath.
  - Pointing at him (or at his tag) wakes him: the head lifts, the eyes open, he blinks now and then, and he settles back to
    sleep when you move away. While the picker is open he stays awake and turns his head to the camera.
  - He is lit from the room's own brightness (`ctx.light()`: the lamps and the time of day), with a soft contact shadow
    under him.
  - He is not a hotspot (the found total stays 19), adds no collision box, and his model loads only after the room's
    first view (`room:settled` + 400 ms).
  - The pet draws only while it is on screen, at about 30 fps.
- **The tag:**
  - A cream chip reads "My cat: Osiris", with a 44 × 44 pencil labelled "Rename your pet". Under it: "Click to change
    pets!" ("Tap…" on touch).
  - Names are up to 20 letters (any alphabet), numbers, spaces, hyphens and apostrophes; other characters are dropped as you
    type. Enter or blur saves, Esc cancels, and an empty name puts the last one back.
  - The name is only ever set as text, and is never sent or stored.
  - The tag never sits on a chip, a dot or the tour's card. Near the edge of a phone screen it slides inward instead of
    hiding. It hides while a drawer, a toy or the picker is open, and it holds still while you point at it (the tour's view
    drifts with the mouse).
  - Clicking the pet or the hint opens the picker; a drag that starts on the pet still turns the view.
- **The picker** is styled like the guitar's menu.
  - Opening it dims the room (`ctx.dim(.45)`), moves the camera to the foot of the bed (`ctx.view`) and hides the tour's card.
  - Tabs: Cat · Dog · Chameleon · Snake · Hamster. Each animal's options (age, coat, colour swatches with names, pattern) show
    live.
  - "Back to Osiris" restores the grey cat and his name; "Done" closes. The name is kept across animals.
  - Keyboard: Tab, the arrow keys within a group (which choose as they move), Enter and Esc. Esc in the name box cancels the
    edit first.
  - On a phone it is a bottom sheet, with the pet in view above it.
  - A new animal loads with a spinner. On closing, if the species changed, a `room:pet` event fires with the species only;
    `site.js` sends it to GoatCounter as "Pet changed: <species>".
  - With the site's sound on, a new cat purrs, a dog sighs and a hamster squeaks (synthesised, through the master sound).
- **The other animals** follow `docs/pets-research.md` (colours, markings, eye colours and how each one sleeps, with sources
  and the places the brief differs from breed standards):
  - **Cat:** kitten or adult; black, orange, grey, brown or white; no pattern, one spot, stripes or spots.
  - **Dog:** puppy or adult, short or long hair; black, grey, white, blonde or brown; spots all over or none. A curled
    "donut" sleeper with drop ears; the long coat has a plumed tail and fringes.
  - **Chameleon:** veiled green (with a tall casque), Nosy Be blue or Ambilobe red. It sits on a twig with its tail in a
    spiral; eyes on turrets that swivel now and then.
  - **Snake:** dark green, corn orange-red or ball python brown; spotted or plain. Loosely coiled, with no eyelids and a
    forked tongue that flicks.
  - **Hamster:** golden, cream or black; none, banded, dominant spot or roan. A round ball with twitching whiskers.
- **Models:**
  - There is one rigged mesh per species and age (and per coat for dogs). Colours and patterns are drawn by the site's shader
    from each model's `_BODY` attribute (along the body, round it, which part), so changing one needs no new download.
  - Choices last for the visit only. The service worker keeps a pet's GLB only after it has loaded once (the existing
    `models/…?v=` cache-first rule).

| GLB (KTX2 + meshopt) | bytes |
|---|---|
| cat_adult (Osiris) | 211,660 |
| cat_kitten | 200,200 |
| dog_adult | 215,224 |
| dog_adult_long | 221,928 |
| dog_puppy | 214,864 |
| dog_puppy_long | 222,688 |
| chameleon | 194,308 |
| snake | 192,964 |
| hamster | 173,072 |

**Frame time** (`Room.bench(4)`, desktop, Intel Iris Xe): at the bed with Osiris on screen, 16.65 ms average (60.1 fps,
p95 16.9 ms). With the record player spinning, also 16.65 ms (60.1 fps). Both are held at the display's 60 Hz.

**How the models are made.**
- The Blender MCP stopped answering early on, so the models are built by headless Blender instead:
  - `tools/room-build/pets_run.py` runs `pets_build.py` (the shared recipe) and `pets_species.py` (one spec per animal).
  - It writes `art-source/pets.blend` and `art-source/pets/*_raw.glb`.
  - `pets_compress.mjs` then resamples the animations and drops channels that never move. It encodes the textures to KTX2,
    quantizes the vertices and applies meshopt.
- The recipe:
  - a metaball skeleton made into a voxel-remeshed mesh, cut flat where it lies on the duvet;
  - ears, eyes and lids added as pieces, and an armature built from the same graph;
  - field-based weights, with a breath bone shared by the torso;
  - AO ray-cast into the vertex colours, and procedural fur, scale and skin maps.
- The open `art-source/mayne-room.blend` is untouched.

**Files.**
- `tools/room-site/play/pets-core.js` (pure: species, options, names, summary) and `play/pets.js` (model, shader, tag,
  picker, sound), built to `assets/js/play-pets.js`.
- `tools/room-site/room.src.js`: the pet as a use target that works from the tour and while walking (`range`, `onHover`),
  `startPets`, and the context handed to the module.
- `tools/room-site/package.json` (build), `assets/js/site.js` (the event), `assets/models/pets/*.glb`.
- `tools/room-build/pets_build.py`, `pets_species.py`, `pets_run.py`, `pets_compress.mjs`.
- `docs/pets-research.md`, `tools/room-site/test/pets.test.mjs`, `tools/room-build/bench/pets-check.mjs`.
- README and CREDITS.

**Verify.**
- `npm test` in `tools/room-site` (pets.test.mjs: 10 tests).
- `node bench/pets-check.mjs <url> tmp/pets`: desktop 41 checks, `--phone` 39, `--calm` (adds reduced motion), and
  `--frames` (adds the frame-time comparison). It now includes the facing checks.
- Regression after the pets: play-check 40/40 (the pet is its own use target), exit-check 8/8, mf-check all passed,
  records-check 55/55, board-check 24/24 and 22/22. mf-phone lists only the overlaps that were already there. The a11y audit
  flagged the hint's accessible name (it now starts with its visible text); its other findings were there before.
- Screenshots: `tmp/pets/*-desk.png`, `*-phone.png`, and `all-<model>-<colour>.png` for each animal.

**Fixed afterwards (phone).** At 390 × 844, after you closed the picker, the bed stop's note card and a dot sat where the
tag goes, so the tag hid and "Tap to change pets!" was gone until you moved. Now the tag takes the nearest clear place
above the pet, a little to either side. It keeps that place while it stays clear, so it doesn't jump as the view settles. It
also steers clear of the bottom bar (found counter, Walk, sound), the step dots and the down arrow. A dot that fades in
under the tag about half a second after the picker closes still moves it once. `pets-check` now taps the tag after it
has settled, as a person would: phone 39/39 twice, desktop 41/41.

## P3. The closet's clothes and shoes (Blender)

Made on top of tag `before-closet` (bd4cc73). "Undo change" resets pets to that tag and restores
`art-source/backup_before-closet/` (both blends) and the closet atlases and EXRs moved to
`art-source/bake/bake_before_closet/`. The box on the shelf and the orange shoebox are kept as they were. Only the closet group was
re-baked (atlas and all four lightmap layers).

**Before.** The rail held eight thick, blocky garments on wire hangers, the shelf stacks were sharp-edged boxes, and the
shoes were one rough pair of sneakers.

**Now** (built by `tools/room-build/closet_parts.py`, applied by `room_closet_edits.py`; research and sources in
`docs/closet-research.md`).
- **Seven garments on slim velvet hangers.** All the hangers are the same 42.5 cm model, and every hook opens the same way.
  - The garments, left to right: two button-up shirts (placket, buttons, point collar), a crewneck, a denim jacket (pockets
    and seams), a bomber (rib collar, cuffs and hem, zip), a hoodie (hood, strings, kangaroo pocket) and a long-sleeve tee.
  - Chinos hang folded over the last hanger's bar.
  - Each garment is a thin drape (2–4 mm at its edges) with 3–5 folds that deepen towards the hem, and sleeves that hang at
    the sides.
  - Warm palette: oxford blue, cream, rust, olive, sand, denim, charcoal.
  - 2.9–3.6k triangles per garment before the site's usual mesh simplification.
- **Softer folded stacks** on the shelf and floor: rounded fold edges, a slight crown and a layer groove.
- **Three pairs of shoes,** heels to the back, set at a slight angle and standing flush on the floor, clear of both doors:
  - white leather low-tops;
  - high-top basketball sneakers (gum sole, burgundy overlays);
  - brown leather boots (welt, lug sole, toe cap, pull tab).
  - Every shoe is a true left or right, with a rounded toe box, a real sole thickness with tread, a tongue, eyelets,
    crossed laces and a padded collar.
  - 3.4–4.1k triangles per shoe.
- **Fabric** is procedural colour, roughness and bump (twill, jersey, knit rib, leather grain), baked into the closet atlas.
  No downloaded textures. The site draws no normal maps, so the weave shows as colour and the folds through the baked light.
- **Texture sizes.** The closet atlas and lightmaps go from 512 to 1024 px (desktop; the phone keeps 512). When packing,
  shoes get 2× the texel density, clothes 1.2× and bare panels 0.55×.

**Numbers.**

| | Before | After |
|---|---|---|
| `room.glb` | 7.76 MB | 8.17 MB |
| `room-mobile.glb` | 4.39 MB | 4.80 MB |
| Draw calls (whole model) | 156 | 156 |
| Triangles (whole model) | 226,879 | 253,979 |
| `closet_interior` triangles, in the page | 2,714 | 29,814 |
| Closet lightmaps, desktop | 4 × ~57 KB | 202 + 66 + 211 + 221 KB |
| Closet lightmaps, phone | — | 65 + 66 + 67 + 70 KB |

- The modelled 53.5k triangles become 29.8k after `compress.mjs`'s simplification.
- The closet lightmaps still load only when you come to the closet.

**Files.**
- `tools/room-build/closet_parts.py` (new), `room_closet_edits.py` (new), `run_closet.sh` (new: `edit`, `bake` and
  `export` steps, Blender at Idle priority).
- `mr_step5.py` (closet 1024 px), `bench/closet-check.mjs` (new).
- `assets/models/room*.glb`, `assets/models/lightmaps/*/closet_*` and `manifest.json`.
- The model version `?v=10` in `room.src.js` and `index.html`; `PLAY_V` 5.
- `docs/closet-research.md`, `docs/skills-research.md` (new).

**Verify.** `node bench/closet-check.mjs <url> tmp/closet --tag=after [--phone] [--frames]` checks:
- no closet lightmaps in the first download, and all four load at the closet;
- both doors open to 105°;
- the interior shows only while a door is open;
- no console errors.

It also takes night and day screenshots of the rail, shelf, floor and shoes.

**Fixed after the first push (v9 → v10).**
- On the live site, the top folded item of each shelf stack showed pure black, and the hanger necks showed as dark blocks.
- Cause: 37 closed parts were built inside out (two stack tops, 16 hanger parts, hooks, eyelets, laces, two boot welts),
  and Cycles bakes an inside-out surface black.
  - `folded()` chose its flip from a pole-cap face with no area, so the choice was unreliable.
  - Other parts were simply wound the wrong way.
- Fix: `closet_parts.outward()` now makes every closed part wind one way and face out. It is checked by signed volume,
  and 0 parts are inside out now. The closet group was re-baked.
- `run_closet.sh export` now clears its lightmap output first, because `compress.mjs` keeps any lightmap that already
  exists.
- `run_closet.sh bake` now keeps the pre-closet files in `bake_before_closet/` and parks a later closet bake in
  `bake_closet_prev/`.

---

# Changes on dev-tidy since `before-tweaks`

Thirteen fixes to the existing site, made on top of tag `before-tweaks` (ae039bd). "Undo change" resets dev-tidy to
that tag and restores `art-source/backup_before-tweaks/` and the EXRs moved to `art-source/bake/bake_before_reach/`.

All checks below were run against the local server (`node bench/serve.mjs 8800` from `tools/room-build`), with
Playwright in Edge. Working screenshots are in `tmp/check/` and are not committed.

---

## 1. The phone on the nightstand (Blender)

**Problem.** The phone lies turned 15° on the nightstand, but its screen's UVs were projected along the room's axes, so
the lock screen sat tilted and off to one side of the glass, with the clock cut off at the left edge.

**Fix.** The screen faces get UVs along the phone's own axes, 0..1 over the glass. The lock-screen art is drawn at the
glass's proportions (600 × 1360) with even margins (`art-source/art/phone.png`, rendered by `render_art.mjs`). Part of
the one shared bake (C9).

**Files.** `art-source/mayne-room.blend` (`phone`), `art-source/art/phone.png`, `tools/room-build/render_art.mjs`,
`tools/room-build/room_reach_edits.py`, `assets/models/*` (export).

**Verify.** Walk to the nightstand (or open the Phone hotspot): the whole time readout sits centred on the glass.

**Screenshots.** `tmp/check/01-blender-phone-after.png` (Blender, after).

## 2. The leadership deck fills the About column

**Problem.** At 1440 the About card was 602 px tall and the leadership deck beside it 394 px, leaving an empty band
under the deck.

**Fix.** At two-column widths the columns stretch to one height and the deck's cards fill it (1440: both 621 px;
1280: 607; 1024: 650). Each card is laid out for that height: larger type (title 1.6–2.1 rem, body 1.14 rem/1.75),
a hairline under the role, amber bullets, the card's number (01–06) top right. Content fills 66–82 % of the card at
1440. The touch rule that set copy to 1 rem no longer shrinks the deck. `docs/card-styles.md` keeps ten other looks
the cards could take, each with CSS on the site's tokens, contrast figures and motion/cost notes.

**Files.** `assets/css/site.css`, `docs/card-styles.md` (new).

**Verify.** About section at 1440, 1280, 1024 and 390: the deck's bottom lines up with the About card's.

## 3. The contact intro

**Problem.** The last section opened with "I'm not looking for new roles" and a line about observability tooling.

**Fix.** Heading "Thanks for stopping *by.*" (the last word keeps the amber `<em>`), and a two-sentence lede that thanks
the visitor and invites a question, an idea or a hello. The window hotspot's drawer uses the same heading and lede and
keeps its LinkedIn line (C12).

**Files.** `index.html` (contact), `assets/js/site.js` (`DETAIL.window`).

**Verify.** Contact section and the Window hotspot show the same words.

## 4. The "This Portfolio" project card


**Problem.** The card showed a mock browser window (an oversized grey "Murray" wordmark, a gradient ring and grey bars)
that looked nothing like the site and collided with the text at some widths; the copy was out of date.

**Fix.** Copy: heading "This Portfolio: a room you can walk through", dateline "Summer 2025 to present, in 3D since 2026",
a paragraph on the Blender room, the four baked light layers blended live with the day/night cycle, KTX2 and meshopt,
and bullets on the tour and walk mode with collision, the 23 things to find and the found counter, the three toys
(the record player's crate described as "public-domain and CC0 recordings", C13), the no-WebGL / no-JavaScript
fallbacks and Save-Data, and the adaptive resolution. Stack chips and "View the source" kept.

**Fix (screens).** The mock window is replaced by five screenshots of the room, 960 × 540 webp (9–40 KB), stepped like
the other projects with a caption each: `01-first-load`, `02-walk-mode`, `03-hotspot-drawer`, `04-guitar-game`,
`05-record-player`. The heading fits on two lines at 1440 and 390. The record player's own panel and crate count use the
same "public-domain and CC0 recordings" wording.

**Files.** `index.html` (`#pp-2` and its figure), `assets/css/site.css`, `assets/images/projects/this-portfolio/*`,
`tools/room-site/play/records.js`, `assets/js/play-records.js`.

**Screenshots.** `tmp/check/pf/1.png`–`5.png` (the captures at 1600 × 900), `tmp/check/04-card-desk.png`,
`tmp/check/04-card-phone.png`.

## 5. The Homework Tracker project

**Problem.** The five screenshots were of an older build (an announcements page and an agenda that no longer exist),
and the copy described features the captures did not show.

**Fix.** Five new screenshots, 800 px wide webp, 10–27 KB each (inside the old budget), each keeping its own shape
(C6): `01-class-calendar`, `02-day-notes`, `03-day-status`, `04-by-class`, `05-work-calendar`. The old five are
deleted. The Snipping Tool notice in three captures is covered with identical parts of other captures or falls under
a blur. Personal details are softly blurred as rounded frosted patches (C7): course section numbers, each day's due
dates and status, the exam's date and time, the next shift, the shift counts and hours, and the work month's grid;
the Canvas box shows only the placeholder domain. Captions say what is blurred. The screen shows each capture whole
on the app's own background (`.device__screen--fit`). The `#pp-0` copy describes only what the captures show.

**Files.** `assets/images/projects/homework-tracker/*`, `index.html`, `assets/css/site.css`.

**Verify.** Projects → Homework Tracker: step through all five at 1440 and 390.

## 6. Mobile navigation

**Problem.** At 980 px and below the section links were hidden, so a phone could not reach them; at 320 px the Résumé
button ran off the bar.

**Fix.** One menu button opens the links as a panel under the bar (48 px rows; two columns on a phone on its side). At
480 px and below Résumé moves into the panel. It is a disclosure: focus goes to the first link, Esc or the button
closes it and returns focus, a tap outside, Tab out, following a link, walking, a drawer or a game close it. The
button steps aside while walking, with a drawer open or in a game, so the panel never covers the walk bar, stick,
drawer, Now Playing pill, sound button, found counter or Walk button (C11). No menu button without JavaScript.

**Files.** `index.html`, `assets/css/site.css`, `assets/js/site.js`, `README.md`.

**Verify.** 320 × 640, 390 × 844, 430 × 932, 844 × 390: open, Tab, Esc, follow a link.

## 7. The sticky note in walk mode

**Problem.** The first-walk note could not be dismissed easily and never went away by itself.

**Fix.** A 44 × 44 × button on a round chip. It closes itself after 25 s on screen; the clock stops while the tab is
hidden. Opening a drawer from walk mode hides it and pauses the clock; when the drawer closes back to walking it
returns with the time it had left. Going back to the tour, the ×, or opening a toy close it for good (C10). Once per
visit.

**Files.** `assets/js/site.js`, `assets/css/site.css`.

## 8. Nothing loads over the loading bar

**Problem.** On a phone the intro copy, dock and toasts could appear over the "Switching on the lights" bar, because a
safety timer revealed them after ~27 s even mid-download.

**Fix.** One ready signal: `whenReady(f)` and the `is-ready` class on `<html>`, set when the room fires `room:settled`
(the bar has finished and the first view is drawn), or at once without WebGL or when held on the still. Everything
that overlays the room waits on it. A 30 s stall of the bar shows the page anyway. "Load the 3D room" from the held
still resets the signal, so the page waits again.

**Files.** `assets/js/site.js`, `tools/room-site/room.src.js`, `assets/js/room.js`.

## 9. The Walk around button

**Problem.** On a phone the glow read as a dark-edged outline: the glow box sat outside the key and scaled, leaving a
dark gap at every peak.

**Fix.** A 2 px warm ring hugging the key with two wide lamplight glows, pulsing by opacity alone (2.2 s); a wider,
brighter sheen (2.9 s); a small give on press. It still pauses behind detail pages, stops once walk mode has been used,
and holds still under reduced motion. Only opacity and transform animate.

**Files.** `assets/css/site.css`.

## 10. Closing a drawer returns you where you were

**Problem.** Closing an infographic drawer left you at the object, not where you clicked it.

**Fix.** ×, Esc, and a click on the room outside the drawer (new) all close it. On the tour the page glides back to the
scroll position you clicked at; walking, your place and heading are kept and the camera eases back to them. Focus
returns to the hotspot. Esc no longer cancels the glide back.

**Files.** `assets/js/site.js`, `tools/room-site/room.src.js`, `assets/js/room.js`.

## 11. The degree frame on the bookshelf (Blender)

**Problem.** The degree sat in a heavy black box frame (7 cm deep, a flat 3 cm border, the certificate sunk inside),
unlike the two certificates on the wall beside it.

**Fix.** Rebuilt like the wall frames: a 26 mm face with 2.5 mm bevels, 28 mm deep, a white 50 mm mat, glass over the
opening, in a matte dark walnut (`frame_diploma`). It leans back 6° against the bookcase's back panel, standing on the
shelf. `diploma_glass` and `spot_diploma` follow it. Part of the shared bake (C9).

**Files.** `art-source/mayne-room.blend` (`diploma`, `diploma_glass`, `spot_diploma`; the frame is the `frame_diploma` material),
`tools/room-build/room_reach_edits.py`, `assets/models/*` (export).

**Screenshots.** `tmp/check/11-blender-diploma-after.png` (Blender), `tmp/check/stilldiff/b-stop2.png` (the shelf stop in the site).

## 12. The pinboard

**Problem.** The Projects board opened straight onto project 1, and its pinned cards could not be picked one by one.

**Fix.** The board opens on an overview (what the four have in common, then the four as large numbered buttons).
Previous and Next go round overview, 1–4; the count ("2 of 4") is of the projects. Each pinned card is a dot of its own
(`pin1`–`pin4`, from `spot_pin1`–`spot_pin4` in the model) that opens its project, with its own pin's hover glow,
"Viewed", the usual 34 px touch reach, on the tour (shelf stop) and walking. The board and its pins share one view of
the whole board, so the other pins stay in reach beside the drawer. The found total rises to 23 by itself (C8).
Fixed on the way: walking left the tour's hidden note card in the list of things dots may not sit under, which hid
dots behind it.
From across the room the board's dot and the four pin dots bunched into a cluster too tight to tap (the audit's
target-size rule caught it), so like the wall of frames the pin dots join the board's dot only once all five sit at
least 44 px apart on screen.

**Files.** `index.html`, `assets/js/site.js`, `assets/css/site.css`, `tools/room-site/room.src.js`,
`assets/js/room.js`, `tools/room-site/test/core.test.mjs`, `README.md`, the `.blend` (`spot_projects` moved to the top
of the frame, `spot_pin1`–`4`).

**Verify.** Shelf stop: tap a pin; Previous from project 1 shows the overview. Walk up to the board: four pin dots.

**Screenshots.** `tmp/check/12-pins-*.png`, `tmp/check/_12a.png`, `tmp/check/12-pins-phone-overview.png`,
`tmp/check/12-pins-glow3.png`. Checks: desktop 15/15, phone 8/8 (after the re-export moved `spot_projects`).

## 13. More room beside the bed (Blender)

**Problem.** In walk mode the record player and the guitar could not be reached: the only way in was a 0.15 m gap
between the bed and the side table, and the approach from the closet side was blocked by the floor lamp, hamper and
ball standing in front of the wardrobe. The guitar and amp stood in the bed's right-hand walkway.

**Fix (option 1, as chosen).** The bed, nightstand, side table and record player stay where they are. The guitar and
amp moved along the right wall, and the lamp, hamper and ball moved to the front wall beside the room door.

| Object | Before (x, z) | After (x, z) | Moved |
|---|---|---|---|
| `guitar` (+ `col_guitar`) | 6.48, 1.76 | 6.48, 2.93 | 1.17 m along the wall, same lean |
| `guitar_amp` (+ `col_amp`) | 6.53, 1.27 | 6.53, 3.42 | 2.15 m, beside the wardrobe |
| `floor_lamp`, `floor_lamp_bulb`, `L_floor_lamp` (+ `col_floor_lamp`) | 6.20, 3.35 | 4.00, 5.55 | front wall, left of the door |
| `hamper`, `hamper_clothes` (+ `col_hamper`) | 6.35, 2.85 | 3.45, 5.52 | front wall |
| `basketball` (+ `col_basketball`) | 5.80, 3.45 | 2.95, 5.62 | on the floor beside the hamper |

(three.js metres: x across the room, z from the window wall.) The guitar went 1.17 m, not 1.3 m: the amp stands between the guitar and the
wardrobe, and with the guitar 1.3 m along, the amp's box (0.62 m deep) would run into the wardrobe at z 3.75. Both
stay clear of the closet doors' swing either way, since the doors open into the room in front of them. Neither the amp nor the floor lamp had a cable in the model (`cable_lamp` is the desk lamp's, which did not
move), so there was nothing to reroute. The floor lamp keeps its warm glow by the door; the 'practical' layer was
re-baked everywhere for it.

**Gaps after the move** (from the `col_*` boxes; the walker is 0.56 m wide, BODY .28):

- bed's right edge to the right wall, from the bed's foot to the side table: **0.85 m** (target 0.80; was 0.58 to the
  guitar and 0.51 to the amp);
- bed's foot corner to the guitar's corner (diagonal): **0.62 m**, under the 0.70 asked for. In front of the guitar the
  floor is open (the bed ends at z 2.50, the guitar starts at z 2.73), and the planned route to it passes no gap under
  **0.75 m**;
- the route from the room's middle to the record player now comes down the right-hand walkway; its tightest gap is
  0.60 m, the bed-to-side-table gap beside the record player, which is unchanged because the bed and side table did not
  move;
- closet doors: both still swing a full 110°; the left door's edge never passes its hinge line (x 6.09) and the amp and
  guitar stand behind it (x 6.36 and up); the right door stops 7 cm short of the sneaker boxes. The `DOOR_MAX` comment
  in `room.src.js` says so.

**Walk from the room's middle** (W held and steered along the planned route; bumps = times furniture slowed the walker
below half speed):

| | Before (desktop) | After (desktop, WASD) | After (phone 390 × 844, joystick) |
|---|---|---|---|
| Record player | no route within 1 m (closest 2.47 m), 12.9 s, 3 bumps, not reached | reached, 4.15 m route, 2.5 s, 0 bumps | reached, 2.6 s, 0 bumps |
| Guitar | no route (closest 1.31 m), 30.1 s, 20 bumps, not reached | reached, 2.25 m route, 1.4 s, 0 bumps | reached, 1.4 s, 0 bumps |

From the walkway both open with a click (record player from 0.80 m, guitar from 0.98 m), and their play views frame them
with nothing in the way.

**Also updated.** The fallback `SOLID` footprints in `room.src.js`. The guitar's "Click to play" chip and the door chips:
the toy chips now stack above any door chip they would cover. A sweep of 160 poses on each size found no overlap before
or after (the guitar and a door chip together in 20 desktop and 3 phone poses). No tour stop shows the guitar; the bed
stop still frames the bed and window.

**After the bake.** No ghost shadow or light leak where the guitar, amp, lamp, hamper or ball stood, by night or day
(`tmp/check/_13-ghost.png`). `qa/still-diff.mjs` against `before-tweaks` changes 0.2–4 % of pixels per tour stop:
the monitors and lava lamp (animated) and the degree frame. `room-still.webp`, `room-still-portrait.webp`
and `og-room.jpg` were re-rendered (the old preview's camera was not recorded; the new one is in the build README).

**Files.** `art-source/mayne-room.blend` and `mayne-room_bake.blend` (git-ignored), `tools/room-build/room_reach_edits.py`,
`tools/room-build/run_bake_reach.sh`, `assets/models/*`, `tools/room-site/room.src.js`, `assets/js/room.js`,
`assets/images/room-still*.webp`, `assets/images/og-room.jpg`, `tools/room-build/README.md`.

**Screenshots.** Bed side and closet side, before and after: `tmp/check/_13-sides-before-after.png`
(`13-before-desk-bedside.png`, `13-after-desk-bedside.png`, `13-before-desk-closet.png`, `13-after-desk-closet.png`).
Collision boxes from above: `tmp/check/13-plan-before.png`, `tmp/check/13-plan-after.png`. The walk:
`13-{before,after}-desk-{records,guitar}.png`, `13-after-phone-{records,guitar}.png`; opening them from the walkway:
`tmp/check/_13-use.png`. Bake: `tmp/check/_13-ghost.png`, `tmp/check/_stilldiff.png`, `tmp/check/_stills-new.png`,
`tmp/check/_og.png`. Measurements: `tmp/check/13-walk-{before-desk,after-desk,after-phone}.json`.

---

## Corrections applied

- **C1** Worked only in the Project_s copy on dev-tidy; the mayne copy was read-only. `docs/` and `tmp/` were created
  as needed.
- **C2** Ran to the end without pauses; the only stop is before a push.
- **C3** Every Blender change checked `bpy.data.filepath` first: `...\Project_s\...\art-source\mayne-room.blend`.
- **C4** Screenshots are saved under `tmp/` and listed by path.
- **C5** `tmp/` is in `.gitignore`; `docs/card-styles.md` is committed; `.mcp.json` is added to `.gitignore` (it must
  never be committed).
- **C6** Homework Tracker: same width and size budget, each capture's own aspect ratio, files named by content, the old
  five deleted, every src/alt/data-cap updated.
- **C7** Shifts, next shift, shift counts and hours, the exam's date and time, and course section numbers are blurred
  as soft frosted patches; the Canvas box shows only the placeholder domain; captions say so.
- **C8** No hard-coded total: the four pins are counted spots and the total became 23 by itself; README line updated.
- **C9** All Blender edits (items 1, 11, 12, 13) were made first, then one re-bake and one re-export, then one commit.
- **C10** Drawer from walk mode hides the note and pauses its 25 s; back to walking it returns with the time left;
  the tour, the × or a toy close it for good.
- **C11** The menu button steps aside while walking, in a drawer or a game, so the panel never covers the stick, walk
  bar, drawer, Now Playing pill, sound button, found counter or Walk button (checked at four sizes).
- **C12** The heading keeps its last word in `<em>`; the window drawer matches and keeps the LinkedIn line.
- **C13** "public-domain and CC0 recordings".
- **C14** You said "push", then "push updates to the live site only, not a local site/server": dev-tidy is pushed and
  `main` is fast-forwarded to it, so GitHub Pages serves this work at https://mmur2x.github.io/PersonalWebsite/. No
  local preview server is left running.
