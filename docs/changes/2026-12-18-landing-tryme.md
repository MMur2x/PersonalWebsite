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
