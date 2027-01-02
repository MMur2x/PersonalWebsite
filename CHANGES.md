# Changes

One file per round in `docs/changes/` (`YYYY-MM-DD-name.md`, newest first). Each one says how to undo it: the
`before-<name>` tag is the state before the round.

| Date | Round | What |
|---|---|---|
| 2027-01-02 | [walk-invite](docs/changes/2027-01-02-walk-invite.md) | the landing page invites you to walk: a living button, a second note, a pair of sneakers; the `/depth-anything` check |
| 2027-01-02 | [walk-only-pets](docs/changes/2027-01-02-walk-only-pets.md) | toys and the pet only in walk mode, smaller labels, pets that look like the animals |
| 2026-12-19 | [daynight-small](docs/changes/2026-12-19-daynight-small.md) | the day/night switch kept small and quiet until the window is open |
| 2026-12-19 | [lighting](docs/changes/2026-12-19-lighting.md) | sunlight through the window; the pet and the cube lit by the room's light |
| 2026-12-19 | [daynight](docs/changes/2026-12-19-daynight.md) | a day/night switch on the window |
| 2026-12-19 | [tryme-anywhere](docs/changes/2026-12-19-tryme-anywhere.md) | "Try me" from anywhere in the room |
| 2026-12-18 | [landing-tryme](docs/changes/2026-12-18-landing-tryme.md) | landing page, "Try me" labels, slower cube, smaller pet tag |
| 2026-12-18 | [closet-cloth](docs/changes/2026-12-18-closet-cloth.md) | closet clothes and cloth |
| 2026-12-09 | [skills-round](docs/changes/2026-12-09-skills-round.md) | the skills round |
| 2026-12-09 | [pets](docs/changes/2026-12-09-pets.md) | the pet on the bed |
| 2026-12-08 | [dev-tidy](docs/changes/2026-12-08-dev-tidy.md) | tweaks and tidy-up |

Older rounds (v5-polish, mobile-fixes, audit-fixes, perf, records, projects-nav) are described in their merge commits.

## Paths in older notes

The round notes keep the paths as they were at the time. Since the tidy round (December 2026):

| Then | Now |
|---|---|
| `tools/room-build/bench/*-check.mjs`, `qa/{clickthrough,a11y-audit,color-audit,export-check,sw-check}.mjs` | `tools/checks/checks/` |
| `tools/room-build/bench/{walk20,lag,render,scroll,download,loadbytes,daynight,rec-measure,…}.mjs`, `qa/{measure,lighthouse,glb-deep,…}.mjs` | `tools/checks/measure/` |
| `tools/room-build/bench/{og-image,pets-look,rec-look,mf-shots}.mjs`, `qa/{look-at,still-diff}.mjs` | `tools/checks/look/` |
| `tools/room-build/bench/{lib,serve}.mjs`, `qa/pw.mjs` | `tools/checks/lib/` |
| `tools/room-build/{bake_all,export_room,lm_convert,mr_step5,records_audio}.py`, `{compress,trim,inspect,matfix,lm-strip-mips,render_art}.mjs`, `run_bake.sh` | `tools/room-build/pipeline/` |
| `tools/room-build/pets_*` | `tools/room-build/pets/` |
| `tools/room-build/room_*_edits.py`, `closet_parts.py`, `proposal_cloth.py`, `run_{bake_reach,bake_v5,closet,proposal}.sh` | `tools/room-build/edits/` |
| `docs/{closet,pets,skills}-research.md` | `docs/research/{closet,pets,skills}.md` |
