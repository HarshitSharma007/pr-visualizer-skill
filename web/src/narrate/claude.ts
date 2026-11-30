import type { Claim, FileCard, Narrative, Walkthrough } from "../core/types";

/**
 * Optional narration with the user's own Anthropic API key, called directly from the browser.
 * The model only *explains* facts the engine already computed; everything it returns is tagged
 * `ai`. The key is kept in localStorage on the user's device and sent only to api.anthropic.com.
 */

export const DEFAULT_MODEL = "claude-sonnet-5-5";
const MAX_PATCH_CHARS = 90_000;

const SYSTEM = `You explain GitHub pull requests to developers who did not write the code, following the PR Visualizer rules:
- Ground everything in the diff you are given. Never invent functions, callers, numbers or test results.
- Plain language. Lead with the answer. Define a project-specific term the first time, in a short phrase.
- Key points only. Each file field is 1–2 short sentences (≤ 45 words).
- If you repeat a number or claim from the PR description, say "the PR description says". Never say tests passed unless you were told CI passed.
- If you can't tell something from the diff, say so plainly ("not visible in the diff").
Return ONLY a JSON object, no prose, no code fences.`;

function buildPrompt(w: Walkthrough) {
  const files = w.files.filter((f) => f.bucket !== "mechanical");
  let budget = MAX_PATCH_CHARS;
  const patches = files.map((f) => {
    const p = f.patch ?? "(patch unavailable)";
    const take = p.slice(0, Math.max(0, Math.min(p.length, budget, 12_000)));
    budget -= take.length;
    return `### ${f.filename} [${f.bucket}${f.groupId ? `, ${f.groupId}` : ""}] +${f.additions} −${f.deletions}${f.changedSpan ? ` lines ${f.changedSpan[0]}–${f.changedSpan[1]}` : ""}
imports (parsed): ${f.imports.filter((e) => e.resolved).map((e) => e.to).join(", ") || "none resolved"}
imported by (parsed): ${f.importedBy.map((e) => e.from).join(", ") || "none found among fetched files"}
\`\`\`diff
${take}${take.length < p.length ? "\n… (truncated)" : ""}
\`\`\``;
  });
  return `PR #${w.pr.number} in ${w.pr.owner}/${w.pr.repo}: "${w.pr.title}" by ${w.pr.author} (${w.pr.state}), ${w.files.length} files, +${w.pr.additions} −${w.pr.deletions}.

PR description:
"""
${(w.pr.body || "(empty)").slice(0, 5000)}
"""

Groups computed by the engine (rename them by purpose, verb-first, ≤ 5 words):
${w.groups.map((g) => `${g.id}: ${g.name} — ${g.files.join(", ")}`).join("\n")}

Mechanical files (do not explain): ${w.files.filter((f) => f.bucket === "mechanical").map((f) => f.filename).join(", ") || "none"}

CI: ${w.tests.ci.summary}. Test files in PR: ${w.tests.testFilesInPR.join(", ") || "none"}.

Diffs:
${patches.join("\n\n")}

Return JSON with this exact shape:
{
  "intent": "one sentence: what changes for the user or system",
  "groups": { "<groupId>": { "name": "verb-first purpose name", "reason": "why these files belong together, one sentence" } },
  "story": [ { "title": "short chapter title", "text": "1–2 sentences", "files": ["path", ...] } ],
  "files": { "<path>": { "why": "why this file needed its own change", "input": "what feeds into it", "thisFile": "what it does in this PR — name the function or value", "result": "what is true after; who uses it", "distinction": "the one misunderstanding to prevent / what this does NOT do" } }
}
The story is a chronological replay with 4–7 chapters: the problem, the core change(s) in review order, supporting changes, tests & evidence, the result. Include every non-mechanical file under "files".`;
}

const ai = (text: unknown): Claim => ({ text: String(text ?? "").trim() || "Not provided.", source: "ai" });

export async function narrate(w: Walkthrough, apiKey: string, model = DEFAULT_MODEL, signal?: AbortSignal): Promise<Narrative> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({ model, max_tokens: 8000, system: SYSTEM, messages: [{ role: "user", content: buildPrompt(w) }] }),
  });
  if (!res.ok) {
    let msg = `Anthropic API returned ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error?.message) msg += `: ${j.error.message}`;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const data = await res.json();
  const text: string = (data.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("The model did not return JSON.");
  const raw = JSON.parse(text.slice(start, end + 1));

  const known = new Set(w.files.map((f) => f.filename));
  const files: Record<string, FileCard> = {};
  for (const [path, c] of Object.entries<Record<string, unknown>>(raw.files ?? {})) {
    if (!known.has(path)) continue; // never render an explanation for a file the PR doesn't touch
    files[path] = { why: ai(c.why), input: ai(c.input), thisFile: ai(c.thisFile), result: ai(c.result), distinction: ai(c.distinction) };
  }
  const groups: Narrative["groups"] = {};
  for (const g of w.groups) {
    const r = raw.groups?.[g.id];
    if (r) groups[g.id] = { name: r.name ? String(r.name) : undefined, reason: r.reason ? ai(r.reason) : undefined };
  }
  return {
    generator: `${model} via PR Visualizer Web`,
    intent: raw.intent ? ai(raw.intent) : undefined,
    groups,
    story: Array.isArray(raw.story)
      ? raw.story.map((s: { title?: string; text?: string; files?: string[] }) => ({ title: String(s.title ?? ""), text: ai(s.text), files: (s.files ?? []).filter((p) => known.has(p) || w.tests.matches.some((m) => m.tests.some((t) => t.path === p))) }))
      : undefined,
    files,
  };
}
