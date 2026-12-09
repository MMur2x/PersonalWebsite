# Ten agent skills worth a look (researched, not installed)

Checked on 2026-12-09. Stars, last push and licence come from the GitHub REST API (`api.github.com/repos/<owner>/<repo>`)
on that day. What each skill does comes from its own `SKILL.md` and README, read on GitHub. Third-party skill registries
(skills.sh, tessl.io, claudeskills.info and others) were used only to find candidates. Their star counts disagree with
GitHub's and with each other, so none of their figures are used here.

**Rules applied.** A skill made the list only if it:
- had a push in the last ~3 months (since early September 2026);
- has a licence;
- covers one of the requested areas;
- needs no paid account for its core use;
- doesn't upload project data, and doesn't need a pipe-to-shell install.

The seven skills already installed were excluded: EL4CTEO/blender-skills, addyosmani/web-quality-skills,
plugin87/ux-ui-agent-skills, meodai/skill.color-expert, nateherkai/scroll-craft, anthropics/skills and
Trystan-SA/product-engineer-skills. Nothing was installed.

## The ten

| # | Skill (repo) | Area | Stars | Last push | Licence |
|---|---|---|---|---|---|
| 1 | `threejs-performance` ([CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills)) | three.js / WebGL performance | 5,027 | 2026-10-19 | MIT |
| 2 | `threejs-gltf-loading` ([gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)) | glTF, Draco / meshopt / KTX2 loading | 14,074 | 2026-12-07 | Apache-2.0 |
| 3 | `threejs-asset-pipeline` (same repo as #1) | glTF-Transform, KTX2, meshopt | 5,027 | 2026-10-19 | MIT |
| 4 | `cloth-sim`, `rigging`, `export-pipeline` ([arjun988/blender-skills](https://github.com/arjun988/blender-skills)) | Blender cloth, rigging, export | 6,463 | 2026-11-06 | MIT |
| 5 | `blender-mcp`, `threejs-perf-loading` ([vladmdgolam/agent-skills](https://github.com/vladmdgolam/agent-skills)) | Blender → GLB for three.js | 9 | 2026-10-14 | MIT |
| 6 | `game-audio` ([PlayableIntelligence/game-creator](https://github.com/PlayableIntelligence/game-creator)) | Web Audio | 399 | 2026-11-04 | MIT (stated in SKILL.md and README) |
| 7 | accessibility skills ([community-access/accessibility-agents](https://github.com/community-access/accessibility-agents)) | Accessibility (WCAG 2.2 AA) | 469 | 2026-12-07 | MIT |
| 8 | `playwright-skill` ([lackeyjb/playwright-skill](https://github.com/lackeyjb/playwright-skill)) | Browser testing, screenshots | 3,356 | 2026-12-01 | MIT |
| 9 | `seo-schema` and the audit ([AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo)) | SEO, Schema.org JSON-LD | 35,230 | 2026-12-01 | MIT |
| 10 | `github-pages` ([julianobarbosa/claude-code-skills](https://github.com/julianobarbosa/claude-code-skills)) and `github-ci` ([greedychipmunk/agent-skills](https://github.com/greedychipmunk/agent-skills)) | GitHub Pages / CI | 18 and 25 | 2026-12-08 and 2026-11-20 | MIT, MIT |

## Notes on each

1. **threejs-performance.**
   - What it covers, per its description: render statistics, memory counters, fewer draw calls (merging, instancing,
     batching, LOD), fill rate, shadows, CPU work per frame and shader stalls.
   - The `upload` lines in the file are about GPU texture uploads, not network uploads.
   - It sits close to this site's own rules (baked light, about 140 draw calls), so expect some advice that doesn't apply.
2. **threejs-gltf-loading.** Covers loading glTF/GLB with DRACO, Meshopt and KTX2, plus animation mixers. It is part of
   a large Apache-2.0 game-dev collection.
   - Caution: install only this skill (`--list` previews them). The recommended `npx skills` route runs a third-party npm
     CLI.
3. **threejs-asset-pipeline.** Shrinks glTF assets with gltf-transform: inspect, validate and optimize commands, Draco,
   meshopt and quantization, KTX2/WebP/AVIF textures, and the loader setup each output needs.
   - That is the same toolset as `compress.mjs`, so it is useful as a second opinion on settings.
4. **arjun988/blender-skills.**
   - `cloth-sim` covers garment blockout, cloth simulation, pin groups, and baking to shape keys or caches.
   - `rigging` covers armatures, IK/FK, constraints and weight painting.
   - `export-pipeline` covers export.
   - Caution: the skills are written for driving Blender through MCP, and they overlap the installed EL4CTEO set. Compare
     them before adding.
5. **vladmdgolam/agent-skills.**
   - `blender-mcp` covers GLB export for three.js, headless export to avoid MCP timeouts, which materials survive glTF,
     and texture optimisation with gltf-transform.
   - `threejs-perf-loading` covers loading performance.
   - Caution: only 9 stars, so a small project. Its asset integrations (Poly Haven, Sketchfab, Rodin, Hunyuan3D) call
     outside services. Leave those unused.
6. **game-audio.** Procedural music and sound effects with the Web Audio API, zero dependencies (per its SKILL.md
   front matter, version 1.3.0).
   - Caution: GitHub detects no licence file. The MIT licence is stated in the skill and the README, which also warns that
     games using `@strudel/web` must be AGPL-compatible. Don't use strudel here.
7. **accessibility-agents.**
   - Six entry skills: the lead for HTML/CSS/JSX, a web audit wizard, documents, Markdown, and developer and GitHub hubs.
     These route to about 107 specialist skills.
   - The bundled scanners run locally, with no telemetry and no account.
   - Caution: its five "GLOW" tools send requests (and, for documents, the named file) to `letitglow.app`. Don't use those.
   - Caution: setup writes hooks, including an edit gate that blocks writes to UI files until a review runs. That is
     intrusive for this repo's workflow.
8. **playwright-skill.** Writes and runs Playwright scripts for screenshots, responsive checks, link checks and similar,
   with a visible browser.
   - Caution: it executes the code it generates on your machine, and `npm run setup` downloads Chromium. The repo's own
     `bench/` scripts already do this job with Edge.
9. **claude-seo.**
   - `seo-schema` finds, validates and writes Schema.org markup.
   - The core audit needs no API keys (README FAQ).
   - Caution: the optional extensions (SE Ranking, Profound, Bing and others) send data to those services, and the Google
     APIs need your Google account. Skip both.
   - Caution: setup creates a Python environment and downloads Chromium. Use the plugin route, not `install.sh`, unless
     you have read the script.
10. **github-pages + github-ci.**
    - `github-pages` (328 lines) covers Pages deployment, custom domains and Actions workflow templates.
    - `github-ci` (85 lines) covers workflow YAML, triggers, caching, test patterns and secrets.
    - Caution: both repos are small (18 and 25 stars). The first ships 137 skills, so take only `github-pages`. It is
      Jekyll-minded, and this site deploys from a branch with no workflow.

## Looked at and left out

| Repo | Why not |
|---|---|
| emalorenzo/three-agent-skills | No licence; last push 2026-01-28 |
| freshtechbro/claudedesignskills (`blender-web-pipeline`) | Last push 2025-11-20 |
| mrgoonie/claudekit-skills (`threejs`) | No licence; last push 2026-04-03 |
| snapsynapse/skill-a11y-audit | Archived |
| AccessLint/skills | No licence detected |
| software-mansion/react-native-audio-api | Its skills are for developing that React Native library, not for using Web Audio |
| majiayu000/claude-skill-registry (`gltf-transform`) | A registry of copied skills: unclear provenance |
| joyco-studio/skills (`webaudio`) | No licence |
| addyosmani/agent-skills, wshobson/agents | Active and MIT, with accessibility and CI skills, but very broad collections. Keep as alternates |

## Sources

- GitHub REST API, `GET /repos/{owner}/{repo}` and `GET /repos/{owner}/{repo}/git/trees/HEAD?recursive=1`, for each repo above (2026-12-09).
- SKILL.md files read raw from GitHub:
  - [threejs-performance](https://github.com/CloudAI-X/threejs-skills/blob/HEAD/skills/threejs-performance/SKILL.md)
  - [threejs-asset-pipeline](https://github.com/CloudAI-X/threejs-skills/blob/HEAD/skills/threejs-asset-pipeline/SKILL.md)
  - [cloth-sim](https://github.com/arjun988/blender-skills/blob/HEAD/.claude/skills/cloth-sim/SKILL.md)
  - [rigging](https://github.com/arjun988/blender-skills/blob/HEAD/.claude/skills/rigging/SKILL.md)
  - [github-ci](https://github.com/greedychipmunk/agent-skills/blob/HEAD/github-ci/SKILL.md)
  - [github-pages](https://github.com/julianobarbosa/claude-code-skills/blob/HEAD/skills/github-pages/SKILL.md)
  - [playwright-skill](https://github.com/lackeyjb/playwright-skill/blob/HEAD/skills/playwright-skill/SKILL.md)
  - [game-audio](https://github.com/PlayableIntelligence/game-creator/blob/HEAD/skills/game-audio/SKILL.md)
- READMEs:
  - [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)
  - [claude-seo](https://github.com/AgriciDaniel/claude-seo)
  - [vladmdgolam/agent-skills](https://github.com/vladmdgolam/agent-skills)
  - [accessibility-agents](https://github.com/community-access/accessibility-agents)
  - [julianobarbosa/claude-code-skills](https://github.com/julianobarbosa/claude-code-skills)
- Registries used to find candidates (figures not used):
  - [tessl.io threejs-performance](https://tessl.io/registry/skills/github/CloudAI-X/threejs-skills/threejs-performance)
  - [skills.sh](https://skills.sh/emalorenzo/three-agent-skills/three-best-practices)
  - [claudecodehq blender playbook](https://www.claudecodehq.com/playbooks/blender-agent-skills)
  - [typingmind cloth-sim](https://www.typingmind.com/skills/arjun988-cloth-sim)
  - [mcpservers playwright-skill](https://mcpservers.org/agent-skills/lackeyjb/playwright-skill)
