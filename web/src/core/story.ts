import type { Claim, StoryStep, Walkthrough } from "./types";

/**
 * Deterministic story + intent, used when no narrative (skill or AI) is present.
 * Built only from facts the engine computed and the author's own words — so PR Replay
 * works for every PR with no model in the loop. A narrative replaces it when available.
 */

/** Strip markdown to readable prose. */
export function plain(md: string): string {
  return md
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+\[[ x]\]\s+/gim, "• ")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/[*_`]{1,3}([^*_`]+)[*_`]{1,3}/g, "$1")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** First meaningful paragraph of the PR body — the author's own framing of the problem. */
export function authorSummary(body: string, max = 320): string | null {
  const paras = plain(body)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 30 && !/^(closes|fixes|resolves|related|ref|cc|summary|description|changes|why)\b[:\s#]/i.test(p) && !/^•/.test(p));
  const p = paras[0];
  if (!p) return null;
  return p.length > max ? p.slice(0, max).replace(/\s+\S*$/, "") + "…" : p;
}

export interface BodyImage {
  url: string;
  alt: string;
  /** nearby label, e.g. "Before" / "After", when the author wrote one */
  label?: string;
}

/** Screenshots the author attached to the PR description (the honest source of "before/after" for UI PRs). */
export function bodyImages(body: string): BodyImage[] {
  const out: BodyImage[] = [];
  const seen = new Set<string>();
  const lines = body.split("\n");
  let lastHeading = "";
  for (const line of lines) {
    const h = /^\s*(?:#{1,6}\s*|\*\*|\|?\s*)(before|after|old|new|current|proposed|screenshot[s]?)\b/i.exec(line);
    if (h) lastHeading = h[1];
    const re = /!\[([^\]]*)\]\(([^)\s]+)[^)]*\)|<img[^>]*?src=["']([^"']+)["'][^>]*?(?:alt=["']([^"']*)["'])?[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const url = m[2] ?? m[3];
      if (!url || seen.has(url) || !/^https:\/\//.test(url)) continue;
      if (/badge|shields\.io|codecov\.io\/.*\/graph|vercel\.com\/button/i.test(url)) continue;
      seen.add(url);
      const alt = (m[1] ?? m[4] ?? "").trim();
      const lab = /\b(before|after|old|new)\b/i.exec(alt)?.[1] ?? lastHeading;
      out.push({ url, alt, label: lab ? lab[0].toUpperCase() + lab.slice(1).toLowerCase() : undefined });
    }
  }
  return out.slice(0, 12);
}

export function fallbackIntent(w: Walkthrough): Claim {
  const s = authorSummary(w.pr.body);
  if (s) return { text: s, source: "author", evidence: ["PR description"] };
  return { text: w.pr.title, source: "author", evidence: ["PR title"] };
}

const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;

export function fallbackStory(w: Walkthrough): StoryStep[] {
  const steps: StoryStep[] = [];
  const intro = authorSummary(w.pr.body, 520);
  steps.push({
    title: "The problem",
    text: intro
      ? { text: intro, source: "author", evidence: ["PR description"] }
      : { text: `The author describes this PR as “${w.pr.title}”. The description is empty, so the reason comes only from the code below.`, source: "author", evidence: ["PR title"] },
    files: [],
  });

  const byPath = new Map(w.files.map((f) => [f.filename, f]));
  for (const g of w.groups) {
    const fs = g.files.map((p) => byPath.get(p)!).filter(Boolean);
    const core = fs.filter((f) => f.bucket === "core");
    const add = fs.reduce((a, f) => a + f.additions, 0);
    const del = fs.reduce((a, f) => a + f.deletions, 0);
    const added = [...new Set(fs.flatMap((f) => f.symbols.filter((s) => s.source === "verified").map((s) => s.name)))].slice(0, 5);
    const syms = [...new Set(fs.flatMap((f) => f.symbols.filter((s) => s.source !== "verified").map((s) => s.name)))].filter((x) => !added.includes(x)).slice(0, 4);
    const newFiles = fs.filter((f) => f.status === "added").length;
    const parts = [
      `${n(fs.length, "file")}, +${add} −${del}${core.length ? `, ${core.length} core` : ""}${newFiles ? `, ${newFiles} new` : ""}.`,
      added.length ? `Adds ${added.map((s) => `\`${s}\``).join(", ")}.` : "",
      syms.length ? `Edits near ${syms.map((s) => `\`${s}\``).join(", ")} (from hunk headers — verify).` : "",
    ].filter(Boolean);
    steps.push({
      title: `${core.length ? "Core" : "Supporting"}: ${g.name}`,
      text: { text: parts.join(" "), source: "verified", evidence: fs.slice(0, 3).map((f) => (f.changedSpan ? `${f.filename}:${f.changedSpan[0]}-${f.changedSpan[1]}` : f.filename)) },
      files: fs.map((f) => f.filename),
    });
  }

  const mech = w.files.filter((f) => f.bucket === "mechanical");
  if (mech.length) {
    const reasons = [...new Set(mech.map((f) => f.bucketReason.toLowerCase()))].join(", ");
    steps.push({ title: "Housekeeping", text: { text: `${n(mech.length, "mechanical file")} (${reasons}) — verified to be what they claim by path, not read line by line.`, source: "heuristic" }, files: mech.map((f) => f.filename) });
  }

  const t = w.tests;
  const testFiles = [...new Set([...t.testFilesInPR, ...t.matches.flatMap((m) => m.tests.map((x) => x.path))])];
  steps.push({
    title: "Tests & evidence",
    text: {
      text: [
        t.testFilesInPR.length ? `${n(t.testFilesInPR.length, "test file")} changed in this PR.` : "No test files change in this PR.",
        t.matches.length ? `${n(t.matches.length, "changed source file")} ${t.matches.length === 1 ? "has" : "have"} a related test by name or import.` : "",
        t.gaps.length ? `${n(t.gaps.length, "file")} with no related test found.` : "",
        `CI: ${t.ci.summary}.`,
      ].filter(Boolean).join(" "),
      source: t.ci.status === "not-run" ? "heuristic" : "verified",
    },
    files: testFiles.slice(0, 8),
  });

  const blockers = w.gates.filter((g) => g.status === "blocker").length;
  const checks = w.gates.filter((g) => g.status === "check").length;
  steps.push({
    title: "The result",
    text: {
      text: `${w.pr.state === "merged" ? "Merged" : w.pr.state === "closed" ? "Closed without merging" : "Open"}: ${n(w.files.length, "file")} changed, +${w.pr.additions} −${w.pr.deletions}. Safety scan: ${blockers ? `${n(blockers, "blocker")}, ` : ""}${checks ? `${n(checks, "item")} to check` : "nothing flagged by the built-in patterns"}. ${w.size.overThreshold ? `Over the 400-line review threshold — review it in the groups above.` : ""}`.trim(),
      source: "verified",
    },
    files: w.files.filter((f) => f.bucket === "core").slice(0, 6).map((f) => f.filename),
  });
  return steps;
}
