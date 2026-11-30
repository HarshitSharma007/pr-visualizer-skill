import type { Gate, Narrative, Walkthrough } from "./types";
import { SCHEMA_VERSION } from "./types";

/**
 * Two JSON shapes the web app accepts (see ../../../schema/walkthrough.md):
 *
 * 1. A full Walkthrough — what "Download JSON" exports. Renders offline, no GitHub calls.
 * 2. A skill hand-off — what the PR Visualizer skill writes inside a coding agent:
 *      { "kind": "pr-visualizer/handoff", "schemaVersion": 1,
 *        "pr": { "url": "...", "headSha": "..." },
 *        "narrative": Narrative,               // explanations, tagged by provenance
 *        "gates": Gate[] }                     // optional: real scanner results (Semgrep, gitleaks…)
 *    The web app re-fetches the PR and recomputes every fact itself, then layers the skill's
 *    narrative and scanner results on top. Facts stay deterministic; the agent only explains.
 */

export interface Handoff {
  kind: "pr-visualizer/handoff";
  schemaVersion: number;
  pr: { url: string; headSha?: string };
  narrative?: Narrative;
  gates?: Gate[];
  notes?: string[];
}

export type Imported = { type: "walkthrough"; w: Walkthrough } | { type: "handoff"; h: Handoff };

export function parseImport(text: string): Imported {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  const o = j as Record<string, unknown>;
  if (o && o.kind === "pr-visualizer/handoff" && typeof (o.pr as { url?: unknown })?.url === "string") return { type: "handoff", h: o as unknown as Handoff };
  if (o && typeof o.schemaVersion === "number" && o.pr && Array.isArray(o.files) && Array.isArray(o.gates)) {
    if ((o.schemaVersion as number) > SCHEMA_VERSION) throw new Error(`This walkthrough uses schema v${o.schemaVersion}; this app reads up to v${SCHEMA_VERSION}. Update PR Visualizer Web.`);
    return { type: "walkthrough", w: o as unknown as Walkthrough };
  }
  throw new Error("Not a PR Visualizer file. Expected a walkthrough.json (exported here) or a handoff.json (written by the skill).");
}

/** Layer a skill hand-off onto a freshly computed walkthrough. */
export function applyHandoff(w: Walkthrough, h: Handoff): Walkthrough {
  const limits = [...w.limits];
  if (h.pr.headSha && !w.pr.headSha.startsWith(h.pr.headSha.slice(0, 7)) && !h.pr.headSha.startsWith(w.pr.headSha.slice(0, 7)))
    limits.unshift(`The skill's explanations were written for commit ${h.pr.headSha.slice(0, 7)}, but the PR head is now ${w.pr.headSha.slice(0, 7)}. Files changed since then may be described out of date.`);
  let gates = w.gates;
  if (h.gates?.length) {
    const byId = new Map(h.gates.map((g) => [g.id, g]));
    gates = w.gates.map((g) => byId.get(g.id) ?? g);
    for (const g of h.gates) if (!w.gates.some((x) => x.id === g.id)) gates.push(g);
  }
  const known = new Set(w.files.map((f) => f.filename));
  const narrative = h.narrative ? { ...h.narrative, files: Object.fromEntries(Object.entries(h.narrative.files ?? {}).filter(([p]) => known.has(p))) } : w.narrative;
  return { ...w, gates, narrative, limits: [...limits, ...(h.notes ?? [])] };
}

/** Load a walkthrough.json / handoff.json from a public gist — sharing with no backend. */
export async function loadGist(id: string, token?: string): Promise<Imported> {
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(id)}`, { headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!res.ok) throw new Error(res.status === 404 ? "Gist not found (it must be public, or readable with your token)." : `GitHub returned ${res.status} for the gist.`);
  const g = await res.json();
  const files = Object.values<{ filename: string; content?: string; truncated?: boolean; raw_url: string }>(g.files ?? {});
  const f = files.find((x) => /walkthrough.*\.json$|handoff.*\.json$/i.test(x.filename)) ?? files.find((x) => x.filename.endsWith(".json"));
  if (!f) throw new Error("That gist has no .json file.");
  const text = f.truncated || !f.content ? await (await fetch(f.raw_url)).text() : f.content;
  return parseImport(text);
}

export function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
