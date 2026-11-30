# PR Visualizer — Skill

An agent skill that turns a GitHub PR link into a plain-language, learning-focused slide deck that makes the PR easy to review.

**Input:** a PR URL. **Output:** a slide deck — PowerPoint first, HTML as the interactive twin — one slide per file change, plus an app-level slide showing what feature is changing, with a demo of the app itself.

![PR Visualizer — Turn any PR into a deck anyone can review](assets/pr-visualizer-ad.png)

## Two ways to use it

| | **PR Visualizer Skill** (this repo's `SKILL.md`) | **PR Visualizer Web** ([`web/`](web/)) |
|---|---|---|
| Where | Inside a coding agent (Claude Code, Cursor, …) | In any browser; static site, no backend |
| Output | PowerPoint + HTML deck, `handoff.json` | Interactive walkthrough with shareable links |
| Depth | AST call graphs, Semgrep, gitleaks, app screenshots | Diff, triage, import map, pattern gates, test matching |
| Explanations | The agent writes them | Optional, with your own Anthropic key, or imported from the skill |

Both follow the same rules and share one data contract ([`schema/walkthrough.md`](schema/walkthrough.md)). The skill hands off to the web app: drop its `handoff.json` on the home page and see the deep analysis visually.

## PR Visualizer Web

![Story view with PR Replay](assets/web-story.png)

Paste a PR link and get five views:

- **Story & Replay**: the PR as chapters (problem → core change → supporting → tests → result) that you can play like a story. It works without AI: the chapters are built from the author's own words and the computed facts.
- **Story Map**: changed files laid out from UI to data, or by package folder when one layer dominates, connected by import statements the engine actually parsed. Hover to trace a file and click to open it.
- **Files**: the skill's per-file card (WHY → INPUT → THIS FILE → RESULT → KEEP THIS DISTINCTION) above the real diff. Every `file:line` is clickable.
- **Before / After**: the author's screenshots from the PR description, labelled mocks, and base vs head code side by side.
- **Evidence**: safety gates on added lines, tests and CI, and an explicit list of what couldn't be checked.

![Story map of a 36-file Flask refactor](assets/web-map.png)

Every sentence carries a badge: **✓ Verified**, **✎ Author's claim**, **≈ Heuristic**, **✦ AI** or **○ Not run**.

```sh
cd web && npm install && npm run dev
```

## What a deck looks like

- **Cover** — the PR in one line, with the real numbers (files, +/−, triage counts)
- **App-level feature slide** — what feature is changing, with a demo of the app itself (real screenshot, or a labelled mock — never a mock passed off as a screenshot), Before/After toggle
- **HLD slide** — the feature's architecture, before → after
- **One slide per file** — header (`PR <number> / <n> of <total>`, filename, full path), numbered group, pale yellow **WHY this file changes** box, **INPUT → THIS FILE → RESULT** flow, pale lavender **KEEP THIS DISTINCTION** box, and a source footer with the commit hash
- **Gates & tests slide** — safety gates (secrets, auth, validation, migrations, breaking changes, dependencies) and test coverage, with honest provenance

Style: **Classic Sketchbook, Clean v2** — pure white background, pale pastel boxes and coloured buttons/cards, handwritten titles (Caveat) with clean Inter body text, thin ink borders, no shadows. All text black, no white text anywhere. No dark mode, no saturated colours.

## Example output

The HLD slide from the sample deck (gitdiagram PR #205) — the feature slice only, changed boxes highlighted, and the distinction that matters:

![HLD slide — how the repo card fits together](assets/hld-slide-clean-v2.png)

The per-file slide — the signature format, with its WHY box, INPUT → THIS FILE → RESULT flow, and KEEP THIS DISTINCTION box — is reproduced in full in `SKILL.md` under "Worked example".

## Install

Copy this folder into your skills directory, e.g.:

```sh
# Claude Code
cp -r pr-visualizer-skill ~/.claude/skills/pr-visualizer

# Muse (custom skills)
cp -r pr-visualizer-skill ~/workspace/custom-skills/pr-visualizer
```

Or add it with a skills manager:

```sh
npx skills add HarshitSharma007/pr-visualizer-skill
```

## Use

Ask your agent to explain a PR, for example:

> Explain https://github.com/ahmedkhaleel2004/gitdiagram/pull/205 as a PR Visualizer deck

The skill fetches the real diff from the GitHub API (no token needed for public repos; it prefers the companion `prviz` CLI when available), triages every file into core / supporting / mechanical, finds the changed functions and their callers from the parsed code, checks the safety gates, and builds the deck — grounding every claim in a `file:line` reference. Every step in `SKILL.md` names its tool and its fallback, so the agent does not have to invent the implementation.

## Example

A sample deck built with this skill: **gitdiagram PR #205, "Tighten the mobile repo card layout"** — 7 slides, cover + interactive phone app-demo + HLD + one slide per file (`main-card.tsx`, `copy-button.tsx`, `export-dropdown.tsx`) + gates & tests. All numbers grounded in the real diff and PR body (closed card 376px → 278px at 390px; 282 tests reported in the PR validation, not re-run). The `main-card.tsx` slide is reproduced in full, filled in, in `SKILL.md` under "Worked example".

View the full sample deck: [`examples/gitdiagram-pr-205/index.html`](examples/gitdiagram-pr-205/index.html) — a single self-contained file; download it and open it in a browser to click through all 7 slides.

## Rules the skill enforces

- **Ground everything in the real diff.** No invented functions, callers, numbers, or test results.
- **Plain language, key points only.** ~120 words max per file card.
- **Parsed edges are facts; guessed edges are suggestions.** Unresolvable calls go in a "Could not trace (dynamic)" bucket, never silently dropped.
- **Test presence is never presented as coverage %.**
- **The deck explains; it does not approve or block.**

## Contributing

The web engine (`web/src/core`) has tests that run against real PRs (`npm test`). Good first contributions: more languages in `imports.ts`, more gate patterns, and new examples in `web/src/examples`.

## Companion project

The CLI that powers the fetching and triage steps (M1: PR → file list with triage) is TypeScript, MIT, and not published on GitHub yet — it will live at `github.com/HarshitSharma007/pr-visualizer` when it is. Until then, the skill's Step 1 gives the exact GitHub API calls to use instead. This skill is the format and workflow; the CLI is the deterministic engine underneath it.

## License

MIT — see [LICENSE](LICENSE).
