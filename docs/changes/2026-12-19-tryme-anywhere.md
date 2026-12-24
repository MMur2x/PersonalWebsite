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
