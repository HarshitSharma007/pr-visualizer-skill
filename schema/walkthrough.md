# PR Visualizer data contract

The skill and the web app share one contract, so the same PR analysis can be read in a coding agent, in a slide deck, or in the browser. The TypeScript source of truth is [`web/src/core/types.ts`](../web/src/core/types.ts).

There are two files.

## 1. `handoff.json` — written by the skill, read by the web app

The skill writes this at the end of a run (SKILL.md, Step 8). It carries what an agent is good at: explanations, and the results of real scanners it could run. It does **not** carry facts about the diff. The web app re-fetches the PR from GitHub and recomputes those itself, so a hand-off can never smuggle in an invented number.

```json
{
  "kind": "pr-visualizer/handoff",
  "schemaVersion": 1,
  "pr": {
    "url": "https://github.com/ahmedkhaleel2004/gitdiagram/pull/205",
    "headSha": "c0d9fe39338572c5991fb1ae133170719a65fd95"
  },
  "narrative": {
    "generator": "PR Visualizer skill (claude-opus-5-5 in Claude Code)",
    "intent": { "text": "On a phone the repo card's buttons stacked up tall and uneven; this packs them into one row.", "source": "ai" },
    "groups": {
      "g1": { "name": "Tighten the mobile repo card", "reason": { "text": "…", "source": "ai" } }
    },
    "story": [
      { "title": "The problem", "text": { "text": "…", "source": "author", "evidence": ["PR description · Why"] }, "files": [] },
      { "title": "The core change", "text": { "text": "…", "source": "ai", "evidence": ["src/components/main-card.tsx:104-179"] }, "files": ["src/components/main-card.tsx"] }
    ],
    "files": {
      "src/components/main-card.tsx": {
        "why":         { "text": "…", "source": "ai" },
        "input":       { "text": "…", "source": "ai" },
        "thisFile":    { "text": "…", "source": "ai", "evidence": ["src/components/main-card.tsx:104-179"] },
        "result":      { "text": "…", "source": "author", "evidence": ["PR description · Impact"] },
        "distinction": { "text": "…", "source": "ai" }
      }
    },
    "facts": [
      { "text": "Closed card at 390px: 376px → 278px tall.", "source": "author", "evidence": ["PR description · Impact"] }
    ]
  },
  "gates": [
    { "id": "secrets", "name": "Secrets / credentials", "status": "clear", "tool": "gitleaks 8.21", "rule": "default ruleset, PR commits only", "findings": [] },
    { "id": "injection", "name": "Input validation / injection", "status": "check", "tool": "semgrep 1.90 (diff-aware)", "rule": "p/default", "findings": [{ "text": "…", "evidence": "src/api/search.ts:41" }] }
  ],
  "notes": ["AST parsed with tree-sitter for TS/TSX; 2 calls could not be traced (dynamic)."]
}
```

Rules the web app enforces when it reads a hand-off:

- **Facts are recomputed.** Files, line counts, triage, imports, tests and CI come from GitHub, not from the hand-off.
- **Unknown files are dropped.** A file card for a path the PR doesn't touch is never shown.
- **Gates replace by `id`.** Built-in browser gates are `secrets`, `auth`, `injection`, `errors`, `migrations`, `breaking` and `deps`. A gate from the hand-off with the same `id` replaces the browser's pattern scan, so real scanner output wins. A gate with a new `id` is added.
- **Stale explanations are flagged.** If `pr.headSha` differs from the PR's current head, the walkthrough says the explanations may be out of date.
- **A gate that didn't run is `"not-run"`**, never `"clear"`.

### Provenance (`source`) — required on every claim

| value | meaning | badge |
|---|---|---|
| `verified` | Computed from the GitHub API, the diff, or parsed source. A fact. | ✓ Verified |
| `author` | Stated by the PR author (description, commit message). Not re-checked. | ✎ Author's claim |
| `heuristic` | A deterministic rule that can be wrong: naming match, hunk header, path alias. | ≈ Heuristic |
| `ai` | Written by a model. An explanation, not evidence. | ✦ AI |
| `not-run` | The check that would produce it did not run. | ○ Not run |

`evidence` is a list of pointers. `path:line` and `path:start-end` refs become clickable in the web app and jump to the line in the diff. Other strings (`"PR description · Impact"`) are shown as plain labels.

Group ids (`g1`, `g2`, …) are assigned by the engine in review order: core first, at most 5 groups. To rename a group, use its id. If you aren't sure which id maps to which files, omit `groups`.

## 2. `walkthrough.json` — exported by the web app

**↓ JSON** in the web app downloads the full computed `Walkthrough`: PR metadata, every analysed file with parsed hunks, groups, gates, tests, the narrative and the run's limits. It opens offline with no GitHub calls. Drop it on the home page, or put it in a public gist and share `https://<site>/#/gist/<gist-id>`.

## Sharing without a backend

| link | loads |
|---|---|
| `#/pr/<owner>/<repo>/<number>` | Live from GitHub, computed in the viewer's browser. |
| `#/pr/…/<tab>` | Opens a specific view: `story`, `map`, `files`, `change` or `evidence`. |
| `#/pr/…/files/<path>` | Opens a specific file. |
| `#/gist/<id>` | A `walkthrough.json` or `handoff.json` stored in a public gist. |
| `#/example/<id>` | A bundled example. |
