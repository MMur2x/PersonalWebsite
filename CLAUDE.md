# Mayne's Room: rules for working in this repo

- **Every new or changed 3D object must pass `/depth-anything` before it is called done. Show the report.** (`.claude/skills/depth-anything/SKILL.md`)
- Never hand-edit the built files `assets/js/room.js`, `assets/js/play-*.js` and `assets/js/found.js`. Edit `tools/room-site/` and run `npm run build` there, then `npm test`.
- Before changing 3D or checks, read `tools/room-build/README.md` and `tools/checks/README.md`.
- Run browser checks one at a time (12 GB of memory).
- Keep every existing feature. Original art only, no brand logos.
