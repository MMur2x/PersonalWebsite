# Playing with things is for walk mode; smaller labels; pets that look like the animals (branch walk-only-pets)

site.css `?v=228`, room.js `?v=244`, site.js `?v=218`, `PLAY_V` 12, `MODEL_V` 4. Before: `main` at `8c1e190`.

- **Walk mode only.** In the tour the cube, the guitar, the record player, the closet doors and the pet do nothing: no glow, no
  pointer, no label, no tag. One rule decides it (`canInteract`, `room/pointing.js`). The dots, the pinboard (the same as its dot)
  and the day/night switch work as before. Leaving walk mode closes what is open and shuts the doors. A line near Walk around says
  "Enter walk mode to play with things in the room" once a visit.
- **Smaller "Try me" labels and pet tag**, the same family: .7 to .9 of their size by distance, never larger close up, pressable
  over at least 44 px, both floating gently (not with reduced motion).
- **New pets.** All nine models are sculpted from signed distance fields instead of metaballs, so a muzzle, a paw, an ear and a
  hind foot keep their own shapes. 70 to 205 KB each, without textures. Fur follows each animal's hair direction, with seven
  see-through layers on a computer (none on phones); snakes have scales and belly plates, the chameleon a grainy skin.
  The grey cat averages about 130 of 255 by day (it was near white).
- **The contact shadow** is draped over the duvet. A pet out of view is no longer drawn.
- **Checks:** `walk-mode.test.mjs` (8 tests); `tryme-check`, `pets-check`, `landing-check` and `play-check` follow the new rule;
  `pets-look.mjs` also photographs outlines and says how alike they are; `pet-bright.mjs` prints the plain average.

Made by `tools/room-build/pets/` (`pets_sculpt.py` is new). The old models and scripts are in git; a copy of the old working files is in
`art-source/backup_before-real-pets/`.
