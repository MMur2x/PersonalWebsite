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
