# Checks

Browser checks, measurements and screenshots for the site. They drive the installed Microsoft Edge with puppeteer-core
(`lib/lib.mjs`) or Playwright (`lib/pw.mjs`, the user-level copy), so no browser is downloaded.

```
npm ci                                   # once
node lib/serve.mjs 8800 [--lan]          # a local server that behaves like GitHub Pages
HEADLESS=1 node checks/<name>.mjs "http://127.0.0.1:8800/PersonalWebsite/index.html?debug" [--phone]
```

Most take the page URL first and `--phone` for the phone profile; each prints its own usage. Checks print one PASS or FAIL
line per test and exit 1 if any failed. Run browser checks one at a time (this PC has 12 GB of memory).

## checks/: pass or fail

- `a11y-audit.mjs`: Accessibility audit of every state (ux-ui-agent-skills a11y-audit + scroll-craft's verify checklist)
- `board-check.mjs`: The Projects pinboard in a real browser: one object with one dot until its drawer is open, then four cards you can pick.
- `clickthrough.mjs`: Click through the whole site in a real browser (webapp-testing)
- `closet-check.mjs`: The open closet in a real browser: both doors open, night and day, what you see and what it costs.
- `color-audit.mjs`: WCAG 2 contrast and APCA for the site's text and background colour pairs
- `contrast-check.mjs`: WCAG AA contrast for the text added in v5, measured against what is really behind it
- `css-same.mjs`: Checks that a CSS refactor changes nothing
- `daynight-check.mjs`: The day/night switch on the window.
- `detail-check.mjs`: The surface detail: every surface has a layer, the download stays in budget, anisotropy is on, and the room still runs without the tiles.
- `exit-check.mjs`: every toy leaves the room as it found it (the cube, the guitar with a song on, the record player)
- `export-check.mjs`: An exported room GLB checked against the one on the site (export-pipeline skill's checklist, for the web)
- `load-check.mjs`: The loading screen always ends: a hung, missing or failed file, a lost graphics context
- `invite-check.mjs`: The invitation to walk on the landing page: the button, the second note (or the paper tag) and the sneakers, at seven sizes. They cover nothing, all start the walk, and are gone and still when they should be.
- `landing-check.mjs`: The landing page (tour stop 0, before the first scroll, not walking): nothing in the room is clickable.
- `mf-bfcache.mjs`: Walk mode, leave the page (a link), come back with Back: is the joystick still up? (the back/forward cache restores the page as it was)
- `mf-check.mjs`: Browser checks for the mobile-fixes round (real Edge, phone emulation with touch, and desktop). Exits 1 if any check fails.
- `mf-phone.mjs`: phone usability at 360x740, 390x844 and 844x390: tap targets under 44x44 px, targets too close
- `nojs-check.mjs`: The page with JavaScript switched off, and the 404 page, on a GitHub-Pages-like server
- `pets-check.mjs`: The pet on the bed in a real browser, the way a visitor meets it: mouse, touch or keys only.
- `play-check.mjs`: Checks the things you can use in the room (play-v1) in a real browser, the way a visitor would: mouse clicks, keys.
- `play-songs.mjs`: Plays every song on both difficulties with the debug bot (it presses each note when you would hear it) and checks the game stays in sync
- `records-check.mjs`: The record player (records round) in a real browser, the way a visitor uses it: mouse, touch or keys only.
- `sections-check.mjs`: The details below the room (Experience, Projects, Skills, About & Leadership, Contact) at seven screen sizes.
- `stubs-check.mjs`: The old page addresses (about.html, blog.html, ...) on a GitHub-Pages-like server
- `sw-check.mjs`: Service worker check (sw.js): first visit, repeat visit (measured), and visits after an update, on desktop and phone.
- `tryme-check.mjs`: "Try me" above the cube, the guitar and the record player.
- `v5-check.mjs`: The v5 features in a real browser, the way a visitor would use them (mouse clicks / taps, keys)

## measure/: numbers

- `daynight.mjs`: Dawn / dusk benchmark: what a visitor sees while the light outside changes.
- `diff-stats.mjs`: per-pixel difference histogram and sharpness (mean luminance gradient) of a-stopN.png vs b-stopN.png in a still-diff folder
- `download.mjs`: Download size: what the page transfers until the room is ready (the night light first, then the other lightmaps), per profile.
- `glb-deep.mjs`: inside a room GLB: every texture (format, size, bytes, users, duplicates) and every vertex attribute
- `lag.mjs`: Lag benchmark: where the time goes while you use the site, on desktop and on a phone (4x slower CPU), for one or more versions.
- `lighthouse.mjs`: Lighthouse on the phone preset (slow 4G, 4x CPU) and on desktop
- `lm-encode.mjs`: Re-encode PNG lightmaps (lm_convert.py output) to KTX2 exactly as compress.mjs does, with a chosen ETC1S quality per layer, for size / quality experiments
- `loadbytes.mjs`: Bytes over the wire on a cold load: before the room's first frame, and before it is fully loaded (every lightmap layer).
- `measure.mjs`: Load and run-time measurements for the room (Step 2a of the skills pass), on desktop and on a phone profile
- `mf-contrast.mjs`: Text colours on the page, measured with getComputedStyle
- `mf-stickdiag.mjs`: watch #stick/#hud/#lookpad from the first byte: every moment they become visible, and why
- `pair.mjs`: Two versions side by side, taking turns in short bursts, so a warm or busy PC slows both alike (use this one to compare frame times)
- `light-match.mjs`: Is an object lit like the room around it? Brightness, colour, direction, contact shadow and exposure against the surface it stands on, at six hours, lamps on and off. The second half of `/depth-anything`.
- `pet-bright.mjs`: How bright the pet is against the duvet, hour by hour
- `rec-measure.mjs`: the record player, measured: how soon the music starts, clicks, levels, frame time
- `render.mjs`: Render benchmark: GPU cost of the room standing still at a tour stop, with vsync off so the real headroom shows.
- `scroll.mjs`: Scroll benchmark: how smoothly the ROOM redraws while you move through the tour.
- `walk20.mjs`: Frame times over a 20-second walk, the way a visitor walks: forward, turning both ways, backing up, looking up and down.

## look/: screenshots and renders

- `depth.mjs`: Does an object read as a solid, separate thing standing on its surface? Depth Anything V2 Small's guess from a screenshot against the true depth, and the real gap under it. The first half of `/depth-anything`; shape only, never lighting. The model (95 MB) is kept in the git-ignored `tmp/`.
- `look-at.mjs`: close-up walk-mode screenshots of points in the room (Blender coordinates), for checking objects by eye
- `mf-shots.mjs`: Screenshots for the mobile-fixes round (before / after), on phone sizes and desktop, with touch emulation on phones.
- `og-image.mjs`: The link-preview picture (assets/images/og-room.jpg)
- `pets-look.mjs`: Every pet model on the bed, close up
- `rec-look.mjs`: Quick look at the record player while building it: walk up, open it, screenshot each screen.
- `montage.mjs`: Pictures side by side, two to a row
- `stills.mjs`: The still pictures of the room (assets/images/room-still*.webp)
- `views.mjs`: 25 fixed views at chosen hours, desktop and phone, for before/after pairs
- `still-diff.mjs`: The still (sharp) frame at each tour stop, from two builds, compared pixel by pixel (pixelmatch).

## lib/: shared

- `object.mjs`: One object in the room for `depth.mjs` and `light-match.mjs`: finds it by name, looks at it from three sides, and draws it in software (outline, distance, facing)
- `lib.mjs`: What the bench scripts share
- `pw.mjs`: Loads Playwright for the QA scripts in this folder without adding it to the repo's dependencies
- `serve.mjs`: A local server that behaves like GitHub Pages for this site, so local measurements match the live one
