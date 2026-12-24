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
