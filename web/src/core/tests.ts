import type { AnalyzedFile, RawBundle, TestReport } from "./types";
import { isTestPath } from "./triage";

const GENERIC = new Set(["index", "utils", "util", "types", "main", "app", "helpers", "constants", "config", "mod", "lib", "init", "__init__"]);

function stemOf(path: string) {
  const base = path.split("/").pop()!;
  return base.replace(/\.(test|spec)(?=\.)/, "").replace(/^test_/, "").replace(/_test(?=\.)|_spec(?=\.)|Tests?(?=\.)/, "").split(".")[0];
}
function dirOf(path: string) {
  return path.split("/").slice(0, -1).join("/");
}

/** Test files that look like they test `source`, by naming convention (SKILL.md Step 7.1). */
export function namingMatches(source: string, candidates: string[]): string[] {
  const stem = stemOf(source);
  const dir = dirOf(source);
  const top = source.split("/")[0];
  return candidates.filter((t) => {
    if (t === source || !isTestPath(t)) return false;
    if (stemOf(t) !== stem) return false;
    const tdir = dirOf(t);
    if (GENERIC.has(stem)) return tdir === dir || tdir === `${dir}/__tests__` || tdir === `${dir}/tests`;
    return t.split("/")[0] === top || tdir.startsWith("test") || tdir.startsWith("spec");
  });
}

export function buildTestReport(files: AnalyzedFile[], bundle: RawBundle): TestReport {
  const testFilesInPR = files.filter((f) => f.isTest && f.status !== "removed").map((f) => f.filename);
  const sources = files.filter((f) => !f.isTest && f.bucket !== "mechanical" && f.status !== "removed" && /\.([cm]?[jt]sx?|py|go|rb|rs|java|kt|swift|cs|php|vue|svelte)$/.test(f.filename));
  const universe = bundle.tree ?? files.map((f) => f.filename);
  const matches: TestReport["matches"] = [];
  const gaps: string[] = [];

  for (const s of sources) {
    const tests: TestReport["matches"][number]["tests"] = [];
    // import-based: any test whose parsed imports resolve to this source
    for (const imp of s.importedBy) {
      if (isTestPath(imp.from) && !tests.some((t) => t.path === imp.from))
        tests.push({ path: imp.from, inPR: testFilesInPR.includes(imp.from), how: "import", source: imp.source });
    }
    for (const t of namingMatches(s.filename, universe)) {
      if (!tests.some((x) => x.path === t)) tests.push({ path: t, inPR: testFilesInPR.includes(t), how: "naming", source: "heuristic" });
    }
    // a test changed in this same PR whose name contains the source's name (ctx.py ↔ test_appctx.py)
    const stem = stemOf(s.filename).toLowerCase();
    if (stem.length >= 3 && !GENERIC.has(stem))
      for (const t of testFilesInPR)
        if (!tests.some((x) => x.path === t) && stemOf(t).toLowerCase().includes(stem)) tests.push({ path: t, inPR: true, how: "naming", source: "heuristic" });
    if (tests.length) matches.push({ source: s.filename, tests });
    else gaps.push(s.filename);
  }

  let ci: TestReport["ci"];
  if (!bundle.checks) ci = { status: "not-run", summary: "CI status not fetched", runs: [] };
  else if (!bundle.checks.length) ci = { status: "none", summary: "No CI checks reported on the head commit", runs: [] };
  else {
    const runs = bundle.checks.map((c) => ({ name: c.name, conclusion: c.status !== "completed" ? "pending" : c.conclusion, url: c.url }));
    const failed = runs.filter((r) => ["failure", "timed_out", "cancelled", "action_required"].includes(r.conclusion ?? ""));
    const pending = runs.filter((r) => r.conclusion === "pending");
    const passed = runs.filter((r) => r.conclusion === "success");
    ci = failed.length
      ? { status: "failure", summary: `${failed.length} of ${runs.length} checks failing on head`, runs }
      : pending.length
        ? { status: "pending", summary: `${pending.length} of ${runs.length} checks still running`, runs }
        : { status: "success", summary: `${passed.length} of ${runs.length} checks passed on head${runs.length - passed.length ? ` (${runs.length - passed.length} skipped/neutral)` : ""}`, runs };
  }

  const cov = bundle.checks?.find((c) => /codecov\/patch|coverage/i.test(c.name));
  const coverage = cov
    ? { text: `Coverage check "${cov.name}" reported: ${cov.conclusion ?? cov.status}. Coverage shows which lines ran, not whether tests check anything.`, source: "verified" as const, evidence: cov.url ? [cov.url] : undefined }
    : { text: "No coverage report found in CI — showing test presence, not coverage.", source: "not-run" as const };

  return { testFilesInPR, matches, gaps, ci, coverage };
}
