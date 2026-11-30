import { describe, expect, it } from "vitest";
import bundle from "../examples/gitdiagram-205.bundle.json";
import { analyze } from "./analyze";
import { parsePatch, changedSpan, symbolsFromHunks } from "./diff";
import { runGates } from "./gates";
import { parsePrUrl } from "./github";
import { extractImports } from "./imports";
import { sensitiveHits, triage } from "./triage";
import type { FileStatus, RawBundle } from "./types";

describe("parsePrUrl", () => {
  it("tolerates /files, trailing slash, query strings and shorthand", () => {
    const want = { owner: "a", repo: "b", number: 12 };
    expect(parsePrUrl("https://github.com/a/b/pull/12")).toEqual(want);
    expect(parsePrUrl("github.com/a/b/pull/12/files?diff=split")).toEqual(want);
    expect(parsePrUrl("https://github.com/a/b/pull/12/")).toEqual(want);
    expect(parsePrUrl("a/b#12")).toEqual(want);
    expect(parsePrUrl("https://github.com/a/b/issues/12")).toBeNull();
  });
});

describe("triage (SKILL.md Step 2)", () => {
  const f = (filename: string, additions = 5, deletions = 5, status: FileStatus = "modified") => ({ filename, additions, deletions, status });
  it("matches whole segments only", () => {
    expect(sensitiveHits("src/auth/session.ts")).toEqual(["auth", "session"]);
    expect(sensitiveHits("src/tokenizer.ts")).toEqual([]);
    expect(sensitiveHits("docs/pricing.md")).toEqual([]);
  });
  it("buckets files", () => {
    expect(triage(f("package-lock.json", 900, 300)).bucket).toBe("mechanical");
    expect(triage(f("src/auth/guard.ts", 1, 0)).bucket).toBe("core");
    expect(triage(f("src/a.test.ts", 80, 0)).bucket).toBe("supporting");
    expect(triage(f("src/util.ts", 6, 4)).bucket).toBe("supporting");
    expect(triage(f("src/util.ts", 6, 5)).bucket).toBe("core");
    expect(triage(f("src/x.ts", 0, 0, "renamed")).bucket).toBe("supporting");
    expect(triage(f("prisma/schema.prisma", 2, 0)).bucket).toBe("core");
  });
});

describe("diff parsing", () => {
  it("numbers lines and finds the head span", () => {
    const main = (bundle as RawBundle).files.find((x) => x.filename === "src/components/main-card.tsx")!;
    const hunks = parsePatch(main.patch);
    expect(hunks).toHaveLength(4);
    expect(changedSpan(hunks)).toEqual([104, 179]); // matches SKILL.md worked example
    expect(symbolsFromHunks(hunks)[0]).toMatchObject({ name: "MainCard", source: "heuristic" });
  });
});

describe("imports", () => {
  it("handles multi-line imports", () => {
    const src = `import {\n  Tooltip,\n  TooltipTrigger,\n} from "~/components/ui/tooltip";\nimport { CopyButton } from "./copy-button";\n`;
    expect(extractImports("a.tsx", src).map((x) => x.specifier)).toEqual(["~/components/ui/tooltip", "./copy-button"]);
  });
});

describe("analyze gitdiagram#205", () => {
  const w = analyze(bundle as RawBundle);
  it("reproduces the skill's numbers", () => {
    expect(w.size.lines).toBe(74);
    expect(w.size.overThreshold).toBe(false);
    expect(w.files.map((f) => [f.filename.split("/").pop(), f.bucket])).toEqual([
      ["main-card.tsx", "core"],
      ["export-dropdown.tsx", "supporting"],
      ["copy-button.tsx", "supporting"],
    ]);
  });
  it("builds a parsed import chain main-card → export-dropdown → copy-button", () => {
    const main = w.files.find((f) => f.filename.endsWith("main-card.tsx"))!;
    const exp = w.files.find((f) => f.filename.endsWith("export-dropdown.tsx"))!;
    expect(main.imports.find((e) => e.to === exp.filename)?.source).toBe("verified");
    expect(exp.importedBy.map((e) => e.from)).toContain(main.filename);
  });
  it("finds the existing MainCard test outside the PR, verified by import", () => {
    const m = w.tests.matches.find((x) => x.source.endsWith("main-card.tsx"))!;
    expect(m.tests[0]).toMatchObject({ path: "src/components/main-card.test.tsx", inPR: false, how: "import" });
    expect(w.tests.testFilesInPR).toEqual([]);
    expect(w.tests.coverage.source).toBe("not-run");
  });
  it("gates are clear, not passed, on a CSS-only change", () => {
    expect(w.gates.every((g) => g.status === "clear")).toBe(true);
  });
});

describe("gates catch real problems", () => {
  it("flags a secret, a route and an empty catch on added lines only", () => {
    const patch = [
      "@@ -1,2 +1,5 @@",
      ' const a = 1;',
      '+const API_KEY = "abcd1234efgh5678";',
      '+app.post("/admin/delete", handler);',
      "+try { x() } catch (e) {}",
      '-const OLD = "sk-ant-should-not-flag-because-removed-000000";',
      " end();",
    ].join("\n");
    const w = analyze({ pr: (bundle as RawBundle).pr, files: [{ filename: "src/server.ts", status: "modified", additions: 3, deletions: 1, patch }], tree: null, contents: {}, checks: null });
    const g = Object.fromEntries(runGates(w.files).map((x) => [x.id, x]));
    expect(g.secrets.status).toBe("blocker");
    expect(g.secrets.findings).toHaveLength(1);
    expect(g.secrets.findings[0].evidence).toBe("src/server.ts:2");
    expect(g.auth.status).toBe("check");
    expect(g.errors.findings[0].evidence).toBe("src/server.ts:4");
  });
});
