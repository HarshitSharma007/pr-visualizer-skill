import { changedSpan, CODE_FILE, definitionsAdded, parsePatch, symbolsFromHunks } from "./diff";
import { nonCodeLines, runGates } from "./gates";
import { groupFiles } from "./group";
import { buildEdges } from "./imports";
import { buildTestReport } from "./tests";
import { BUCKET_ORDER, languageOf, triage } from "./triage";
import { SCHEMA_VERSION, type AnalyzedFile, type ImportEdge, type RawBundle, type Walkthrough } from "./types";

export const REVIEW_THRESHOLD = 400;
export const LARGE_PR_FILES = 100;

/** RawBundle → Walkthrough (everything except the narrative). Pure and deterministic. */
export function analyze(bundle: RawBundle): Walkthrough {
  const tree = bundle.tree ? new Set(bundle.tree) : null;
  const limits: string[] = [...(bundle.notes ?? [])];

  const files: AnalyzedFile[] = bundle.files.map((f) => {
    const t = triage(f);
    const hunks = parsePatch(f.patch);
    return {
      ...f,
      bucket: t.bucket,
      bucketReason: t.reason,
      sensitive: t.sensitive,
      isTest: t.isTest,
      language: languageOf(f.filename),
      hunks,
      changedSpan: changedSpan(hunks),
      symbols: CODE_FILE.test(f.filename) ? mergeSymbols(definitionsAdded(hunks), symbolsFromHunks(hunks)) : [],
      imports: [],
      importedBy: [],
      patchMissing: !f.patch && f.additions + f.deletions > 0,
    };
  });

  // Import edges from every file whose head content we have (changed files + fetched tests).
  const byPath = new Map(files.map((f) => [f.filename, f]));
  const allEdges: ImportEdge[] = [];
  for (const [path, c] of Object.entries(bundle.contents)) {
    if (!c.head) continue;
    const edges = buildEdges(path, c.head, tree);
    allEdges.push(...edges);
    const f = byPath.get(path);
    if (f) f.imports = edges;
  }
  for (const e of allEdges) {
    const target = byPath.get(e.to);
    if (target && e.resolved && !target.importedBy.some((x) => x.from === e.from)) target.importedBy.push(e);
  }

  // test → source map (by import first, then naming) for grouping
  const testOf = new Map<string, string>();
  for (const f of files) {
    if (!f.isTest) continue;
    const imp = f.imports.find((e) => e.resolved && byPath.has(e.to) && !byPath.get(e.to)!.isTest);
    if (imp) testOf.set(f.filename, imp.to);
  }

  const groups = groupFiles(files, testOf);
  const skip = new Map<string, Set<number>>();
  for (const f of files) {
    const src = bundle.contents[f.filename]?.head;
    if (src) skip.set(f.filename, nonCodeLines(f.filename, src));
  }
  const gates = runGates(files, skip);
  const tests = buildTestReport(files, bundle);

  files.sort((a, b) => {
    const ga = groups.findIndex((g) => g.id === a.groupId), gb = groups.findIndex((g) => g.id === b.groupId);
    const ia = ga === -1 ? 99 : ga, ib = gb === -1 ? 99 : gb;
    if (ia !== ib) return ia - ib;
    if (ia !== 99) {
      const g = groups[ia].files;
      return g.indexOf(a.filename) - g.indexOf(b.filename);
    }
    return BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket] || a.filename.localeCompare(b.filename);
  });

  const lines = bundle.pr.additions + bundle.pr.deletions;
  if (files.some((f) => f.patchMissing)) limits.push("GitHub returned no patch for some files (binary or too large). They are labelled “changed — patch unavailable”, never explained from guesses.");
  if (!tree) limits.push("Repository file tree unavailable — import paths could not be resolved and tests outside the PR were not searched.");
  if (bundle.files.length < bundle.pr.changedFiles) limits.push(`GitHub listed ${bundle.files.length} of ${bundle.pr.changedFiles} changed files (API limit is 3,000).`);
  limits.push("No AST parsing in the browser: definitions added on + lines are read straight off the diff, but “near” functions come from hunk headers and are marked “inferred — verify”.");
  limits.push("“Imported by” only covers files in this PR and the tests we fetched; the rest of the repo is not indexed.");

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    generator: "web",
    pr: bundle.pr,
    files,
    groups,
    gates,
    tests,
    size: {
      lines,
      overThreshold: lines > REVIEW_THRESHOLD,
      largeMode: bundle.pr.changedFiles > LARGE_PR_FILES,
      coreCount: files.filter((f) => f.bucket === "core").length,
      supportingCount: files.filter((f) => f.bucket === "supporting").length,
      mechanicalCount: files.filter((f) => f.bucket === "mechanical").length,
    },
    limits,
  };
}

function mergeSymbols(defs: AnalyzedFile["symbols"], near: AnalyzedFile["symbols"]) {
  const names = new Set(defs.map((d) => d.name));
  return [...defs, ...near.filter((n) => !names.has(n.name))];
}
