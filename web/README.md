# PR Visualizer Web

**Understand any PR. Visually.** Paste a GitHub pull request and get an interactive walkthrough: a replayable story, a map of the change, file-by-file explanations next to the real diff, before/after views, and an evidence panel that never shows a check as passed when it didn't run.

It's a static site. Everything runs in the visitor's browser. There's no server and no sign-up, and no code leaves their machine except to GitHub (and to Anthropic, only if they add their own key for explanations).

## Run it

```sh
cd web
npm install
npm run dev        # http://localhost:5173
npm test           # engine tests (vitest)
npm run build      # static site in dist/ — deploy anywhere (Vercel, Netlify, GitHub Pages)
```

## How it fits with the skill

```
                ┌──────────────── PR Visualizer Skill (in Claude Code etc.) ─────────────┐
 PR URL ──►     │ AST call graph · Semgrep · gitleaks · file cards · deck · handoff.json │──┐
   │            └────────────────────────────────────────────────────────────────────────┘  │
   │                                                                                         ▼
   │            ┌──────────────── PR Visualizer Web (this folder) ───────────────────────────────┐
   └──────────► │ core/  fetch → triage → diff → imports → gates → tests   (facts, deterministic)  │
                │ narrate/  optional Claude call with the user's key        (explanations, ✦ AI)  │
                │ ui/   Story & Replay · Map · Files · Before/After · Evidence                    │
                └────────────────────────────────────────────────────────────────────────────────┘
```

`src/core` is a TypeScript port of SKILL.md Steps 1, 2, 6 and 7: the same triage rules, the same honesty rules and the same 400-line threshold. The skill's deeper steps (tree-sitter call graphs, real scanners) need a machine, so they come in through `handoff.json`. See [`../schema/walkthrough.md`](../schema/walkthrough.md).

| Folder | What's in it |
|---|---|
| `src/core/` | The engine. Pure functions over a `RawBundle` (PR + files + tree + contents + CI) → `Walkthrough`. No React. |
| `src/narrate/` | The optional Claude narration. It only explains facts the engine computed, and every sentence is tagged `ai`. |
| `src/ui/` | React views. Hand-drawn shapes use rough.js with fixed seeds, so they don't jitter. |
| `src/examples/` | Offline example bundles (built with `scripts/make-example.mjs` from a git clone) and labelled app demos. |

### Adding an example

```sh
git clone https://github.com/<owner>/<repo> /tmp/repo && git -C /tmp/repo fetch origin pull/<n>/head:pr
node scripts/make-example.mjs /tmp/repo <base-sha> <head-sha> examples-src/<id>.meta.json src/examples/<id>.bundle.json
```

Then register it in `src/examples/index.ts`.

## Design rules (from the skill)

- Light theme only, with all text in black `#161616`. Pastel fills only (yellow, lavender, mint, peach). 1.5px ink outlines. Handwritten headings (Caveat) used sparingly; Inter for body text; IBM Plex Mono for code. Fonts are self-hosted.
- Green means new, amber means changed, red means removed. A text label always goes with the colour.
- Every claim carries a provenance badge. A mock is always labelled as a mock.
