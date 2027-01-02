# The landing page invites you to walk; every 3D object gets checked (branch walk-only-pets)

site.css `?v=229`, room.js `?v=245`, site.js `?v=219`, `PLAY_V` 13. Before: the walk-only-pets round, same branch.

- **The Walk around button** has a small walking figure, breathes with its glow, and every seven seconds gives one hop with a ring
  and a sheen. Pointing at it: a faster figure and an arrow. Pressing: one quick ring. The `<button>` is a box that never moves;
  only `.walkface` inside it does. Quiet once walk mode has been used.
- **A second sticky note**, "Or walk around the room", with a drawn arrow to the button; pressing it starts the walk. `site.js`
  measures the page: where the note does not fit (phones) a paper tag hangs from the button instead.
- **A pair of sneakers** on the rug (`play/sneakers.js`, model in `tools/room-build/sneakers/`): four small steps into the room, at
  most twice, with prints that fade. They choose the spot the page covers least, so they stand elsewhere at each screen size.
  Pressing them starts the walk. While walking they are scenery: nothing to click or bump into.
- **`/depth-anything`** (`.claude/skills/depth-anything/`): two checks for every new or changed object, its shape
  (`look/depth.mjs`) and its light (`measure/light-match.mjs`). `CLAUDE.md` asks for both.
- **Cheaper at rest.** An animation on an `<svg>`, or on anything inside one, makes the browser work the page out again every frame.
  The figure's limbs and both notes' arrows are therefore pictures inside plain boxes that move.
- **Reduced motion:** nothing moves; the button has an amber outline, the arrow is complete, the sneakers stand still.
- **Checks:** `invite-check.mjs`, `sneakers.test.mjs`.
