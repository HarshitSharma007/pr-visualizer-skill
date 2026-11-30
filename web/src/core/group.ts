import type { AnalyzedFile, Group } from "./types";
import { BUCKET_ORDER } from "./triage";

const MAX_GROUPS = 5;

function dirKey(path: string) {
  const parts = path.split("/").slice(0, -1);
  // drop test folder names so a test groups with the code it lives next to
  const cleaned = parts.filter((p) => !["__tests__", "tests", "test", "spec", "specs"].includes(p));
  return cleaned.slice(-2).join("/") || "(root)";
}

function prettyDir(key: string) {
  if (key === "(root)") return "repository root";
  return key;
}

/**
 * Deterministic grouping (SKILL.md Step 2): non-mechanical files grouped by the directory they
 * live in, tests attached to the code they cover, ordered core-first, at most 5 groups.
 * A group's *purpose* name is an explanation, so the engine only gives a neutral directory label;
 * the narrative (skill or AI) can rename it, and the UI badges where the name came from.
 */
export function groupFiles(files: AnalyzedFile[], testOf: Map<string, string>): Group[] {
  const buckets = new Map<string, AnalyzedFile[]>();
  for (const f of files) {
    if (f.bucket === "mechanical") continue;
    const anchor = f.isTest && testOf.has(f.filename) ? testOf.get(f.filename)! : f.filename;
    const key = dirKey(anchor);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(f);
  }

  const score = (fs: AnalyzedFile[]) => ({
    core: fs.filter((f) => f.bucket === "core").length,
    lines: fs.reduce((a, f) => a + f.additions + f.deletions, 0),
  });
  let entries = [...buckets.entries()].sort((a, b) => {
    const sa = score(a[1]), sb = score(b[1]);
    return sb.core - sa.core || sb.lines - sa.lines;
  });

  if (entries.length > MAX_GROUPS) {
    const keep = entries.slice(0, MAX_GROUPS - 1);
    const rest = entries.slice(MAX_GROUPS - 1).flatMap((e) => e[1]);
    entries = [...keep, ["(other)", rest]];
  }

  return entries.map(([key, fs], i) => {
    fs.sort((a, b) => BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket] || Number(a.isTest) - Number(b.isTest) || b.additions + b.deletions - (a.additions + a.deletions));
    const id = `g${i + 1}`;
    for (const f of fs) f.groupId = id;
    const s = score(fs);
    const name = key === "(other)" ? "Other changes" : `Changes in ${prettyDir(key)}`;
    return {
      id,
      number: i + 1,
      name,
      reason: {
        text: key === "(other)"
          ? `${fs.length} files from smaller areas, merged to keep the story to ${MAX_GROUPS} groups.`
          : `${fs.length} file${fs.length > 1 ? "s" : ""} in ${prettyDir(key)} — ${s.core} core, ${s.lines} lines changed.`,
        source: "verified",
      },
      files: fs.map((f) => f.filename),
    };
  });
}
