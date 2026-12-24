# Agent skills used on this site

Skills are instructions (Markdown) that Claude Code follows. They are installed for this PC user only, in
`%USERPROFILE%\.claude\skills\<name>\` (the same folder as the earlier rounds' color-expert, frontend-design and ux-ui-* skills),
never in this repo. Each was shallow-cloned to `C:\Users\Owner\Project_s\skill-src\<repo>` (outside the site; the profile folder
itself is not writable here), read in full together with every script it mentions, and only the named skill folder was copied.
No installer was run (no npx, npm, pip or `curl | sh` from these repos), and no hooks, MCP servers, API keys, paid add-ons or
anything that uploads files were installed.

Checked 2026-12-09.

| # | Skill | Repo | Commit installed | Licence |
|---|---|---|---|---|
| 1 | threejs-performance | https://github.com/CloudAI-X/threejs-skills | `0e181866f095b5f06d005133876e926515390d95` | MIT (root `LICENSE`) |
| 2 | threejs-gltf-loading | https://github.com/gamedev-skills/awesome-gamedev-agent-skills | `38c4a0267b7fc7e454a53186992ba30d209f04ac` | Apache-2.0 (root `LICENSE`, `NOTICE` copied with it) |
| 3 | threejs-asset-pipeline | https://github.com/CloudAI-X/threejs-skills | `0e181866f095b5f06d005133876e926515390d95` | MIT |
| 4 | cloth-sim, rigging, export-pipeline | https://github.com/arjun988/blender-skills | `904f095d8f36a6e72adaebb08d07f884a074743d` | MIT (root `LICENSE`) |
| 6 | game-audio | https://github.com/PlayableIntelligence/game-creator | `53676bd2a524989745ce7cbd4128c17e8a20dd3d` | MIT, stated in the files (see below) |
| 9 | seo-schema | https://github.com/AgriciDaniel/claude-seo | `b209a0976b2bf5b1363c537c2505a53c2680316f` | MIT (`skills/seo-schema/LICENSE.txt`, root `LICENSE`) |
| 10 | github-pages | https://github.com/julianobarbosa/claude-code-skills | `b8a6519f81805c3c441f27d211fc1e06bd65268b` | MIT (root `LICENSE`) |
| 10 | github-ci | https://github.com/greedychipmunk/agent-skills | `a0eb9bc0a26579bd594ce2f912ea6e402d47e37a` | MIT (root `LICENSE`) |

## What each was used for, and what was skipped

**1. threejs-performance.** Used to look for draw-call savings (merging, instancing) and per-frame CPU work, and to check the
warm-up (`renderer.compile`). Result: room.glb has 155 primitives in 100 meshes and only one mesh is used twice, so instancing
has nothing to share; merging would break the named pivots, hotspot glows, lightmap groups and raycast targets the room
depends on, for a small gain. Kept as is. Skipped on purpose: everything about real-time shadows and dynamic lights (the room is
lit by baked lightmaps), WebGPU/TSL, post-processing.

**2. threejs-gltf-loading.** Checked the loader set-up against it: one KTX2Loader with an explicit transcoder path (needed: three is
pinned at r170, before the default decoder folders), one GLTFLoader with the Meshopt decoder, shared by the room and the pets;
no Draco (the files use meshopt); a byte-weighted loading bar and a still-picture fallback on errors; the pets other than Osiris
load only when picked. All already as the skill recommends. Added a loading state on the chosen animal's tab in the pet picker.
Skipped: the repo's npm installer (only this one folder was copied), AnimationMixer cross-fades (the pets' clips are separate
one-shots by design), the `window.scene` debug hook.

**3. threejs-asset-pipeline.** Second opinion on `tools/room-build/pipeline/compress.mjs`. Followed: lightmaps are stored without mip
levels (the site samples level 0 only: `minFilter = LinearFilter`), via `lm-strip-mips.mjs` for the files already made (level 0
kept byte for byte) and `mips: false` in compress.mjs for new ones: 25% off every lightmap. Not followed: re-encoding at a
higher ETC1S `compressionLevel` (not bit-identical), `join`/`palette`/`flatten`/`instance` (they break the names and
per-material keys the site uses), `npx @gltf-transform/cli` and the KTX-Software CLI (the pipeline already uses the libraries).

**4. cloth-sim, rigging, export-pipeline.** Overlap with the EL4CTEO `blender-agent-skills` plugin (1.4.2), kept side by side:
- rigging / animation loops: Osiris already has a rig with breathe, ear, tail, tongue, swivel and whisker clips (pets round,
  EL4CTEO `blender-animation` was followed for the loop checks); nothing new was needed.
- cloth-sim: its presets (quality, bending, mass), pin groups and 20-60 frame pre-roll were used for the proposed draped
  versions; EL4CTEO `blender-simulation` / `blender-clothing` for the headless bake.
- export-pipeline: its checklist (applied transforms, scale, axes, no stray empties, normals, names) was run on every export;
  EL4CTEO `blender-export-pipelines` and `blender-asset-qa` for the glTF/web specifics.
Skipped: the repo's `.mcp.json` (it starts an MCP server through `uvx`; this PC uses its own), FBX/USD/Alembic targets.

**6. game-audio.** There is no licence file at the repo root. MIT is stated in `skills/game-audio/SKILL.md` line 5
(`license: MIT`), `.claude-plugin/marketplace.json` line 21 (`"license": "MIT"`) and `README.md` lines 209-211; the root
`package.json` says ISC, which conflicts. Copied without `bgm-patterns.md` and `strudel-reference.md` (Strudel is AGPL-3.0 and
was not used or installed). Followed: one shared AudioContext made on the first tap, every sound through one master gain,
fast-attack/exponential-fall envelopes, one shared noise buffer, effects at UI-click levels well under the music. Used for
`tools/room-site/lib/sfx.js`.

**9. seo-schema.** Its rules (absolute URLs, JSON-LD in the first HTML, no placeholders) and its audit list were used to check
the pages, sitemap, robots and share tags. Skipped: its `parse_html.py` runner (needs the plugin's Python runtime and fetches
pages), the wider claude-seo plugin, paid extensions, Google API hook-ups and its Chromium download. No structured data was
added in this round (the Person schema is saved for its own round).

**10. github-pages + github-ci.** github-ci: `.github/workflows/check.yml` (read-only token, actions pinned by commit SHA, npm
cache, timeout, concurrency). github-pages: the checks on `.nojekyll`, 404.html, cache busting, the service worker and
custom-domain readiness. Skipped: every Jekyll step (this site is plain files from `main`), the deploy workflows (Pages keeps
deploying from the branch), and its two shell scripts (read, not run: they need `dig`/`gh`/`jq` and stop early under
`set -e`).

## Projects, About & Leadership and navigation round

| # | Skill | Repo | Commit | Licence |
|---|---|---|---|---|
| 11 | frontend-design | https://github.com/anthropics/skills (`skills/frontend-design` only) | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Apache-2.0 (`skills/frontend-design/LICENSE.txt`) |

Shallow-cloned to `C:\Users\Owner\Project_s\skill-src\anthropic-skills`, `SKILL.md` read in full. The copy already in
`%USERPROFILE%\.claude\skills\frontend-design` from an earlier round is byte-for-byte the same folder (`diff -rq`: no
differences), so nothing was copied over it.

**11. frontend-design.** Used for the restraint it asks for more than for its boldness: the brief (this site's tan lamplight
palette, cream cards, one amber accent, Inter, the existing 3D keys) wins, and the one place colour is spent is the leadership
deck, where each card takes one of the room's string-light colours (amber, rose, teal, violet, green) as a 4 px bar, a soft
gradient numeral, a role pill and its index row. Followed: no new fonts, no generic card kit or fade-up on everything, numbered
markers only where the sequence is real (the six cards, 01-06, which the brief asked for), motion only where it says something
(the deck's lean and glow, none under reduced motion). Skipped: its push for a distinctive display face and for a new aesthetic
direction (the site already has one).

Also used this round, already installed: ux-ui-a11y-audit (focus order, the menu's focus trap and focus return, 44 px targets,
label-in-name for the renamed buttons and the "you are here" button), ux-ui-design-qa and web-quality-skills accessibility /
core-web-vitals (no layout shift from the screenshot control: its caption keeps a fixed two-line height; lazy thumbnails;
IntersectionObserver and CSS sticky instead of scroll handlers), and color-expert (the accent tones and their contrast,
checked by `checks/color-audit.mjs`).
