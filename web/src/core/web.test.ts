import { describe, expect, it } from "vitest";
import flask from "../examples/flask-5812.bundle.json";
import flaskRoute from "../examples/flask-6133.bundle.json";
import gd from "../examples/gitdiagram-205.bundle.json";
import { analyze } from "./analyze";
import { applyHandoff, parseImport } from "./handoff";
import { buildStoryMap, layerOf } from "./layers";
import { authorSummary, bodyImages, fallbackStory } from "./story";
import type { RawBundle } from "./types";

describe("layers", () => {
  it("assigns layers from paths", () => {
    expect(layerOf("src/components/main-card.tsx")).toBe("ui");
    expect(layerOf("src/hooks/useThing.ts")).toBe("state");
    expect(layerOf("app/api/users/route.ts")).toBe("api");
    expect(layerOf("prisma/schema.prisma")).toBe("data");
    expect(layerOf("src/flask/ctx.py")).toBe("logic");
    expect(layerOf("docs/shell.rst")).toBe("infra");
    expect(layerOf("tests/test_appctx.py", true)).toBe("tests");
  });
  it("lays out a large PR deterministically with no overlapping nodes", () => {
    const w = analyze(flask as unknown as RawBundle);
    const a = buildStoryMap(w), b = buildStoryMap(w);
    expect(a).toEqual(b);
    const pos = new Set(a.nodes.map((n) => `${n.x},${n.y}`));
    expect(pos.size).toBe(a.nodes.length);
    expect(a.edges.length).toBeGreaterThan(5); // python relative imports resolved
    for (const e of a.edges) expect(a.nodes.some((n) => n.id === e.from) && a.nodes.some((n) => n.id === e.to)).toBe(true);
  });
});

describe("fallback story", () => {
  it("starts from the author's words and never claims AI", () => {
    const w = analyze(flask as unknown as RawBundle);
    const s = fallbackStory(w);
    expect(s[0].text.source).toBe("author");
    expect(s[0].text.text).toMatch(/RequestContext/);
    expect(s.every((x) => x.text.source !== "ai")).toBe(true);
    expect(s.at(-1)!.title).toBe("The result");
    expect(w.size.overThreshold).toBe(true);
  });
  it("summarises the PR body", () => {
    expect(authorSummary("closes #1\n\nThis fixes the thing that broke when users log in twice.")).toMatch(/^This fixes/);
    expect(authorSummary("")).toBeNull();
  });
});

describe("real PRs", () => {
  it("reads added definitions straight off the diff (flask#6133 adds `query`)", () => {
    const w = analyze(flaskRoute as unknown as RawBundle);
    const sc = w.files.find((f) => f.filename === "src/flask/sansio/scaffold.py")!;
    expect(sc.symbols[0]).toMatchObject({ name: "query", source: "verified" });
    expect(w.gates.filter((g) => g.status === "blocker")).toHaveLength(0);
  });
  it("does not flag routes in docs or docstrings, and keeps docs symbol-free (flask#5812)", () => {
    const w = analyze(flask as unknown as RawBundle);
    const auth = w.gates.find((g) => g.id === "auth")!;
    expect(auth.findings.filter((f) => /\.rst|ctx\.py:127/.test(f.evidence))).toHaveLength(0);
    expect(w.files.filter((f) => f.filename.endsWith(".rst")).every((f) => f.symbols.length === 0)).toBe(true);
    const ctx = w.tests.matches.find((m) => m.source === "src/flask/ctx.py");
    expect(ctx?.tests.map((t) => t.path)).toEqual(expect.arrayContaining(["tests/test_appctx.py", "tests/test_reqctx.py"]));
  });
});

describe("screenshots in PR bodies", () => {
  it("extracts before/after images and skips badges", () => {
    const body = "## Before\n![old](https://user-images.githubusercontent.com/1/a.png)\n## After\n<img src=\"https://github.com/user-attachments/assets/b\" alt=\"x\">\n![ci](https://img.shields.io/badge/x)";
    const imgs = bodyImages(body);
    expect(imgs.map((i) => i.label)).toEqual(["Old", "After"]);
    expect(imgs).toHaveLength(2);
  });
});

describe("handoff", () => {
  it("parses and layers a skill hand-off without trusting unknown files", () => {
    const w = analyze(gd as unknown as RawBundle);
    const imp = parseImport(JSON.stringify({
      kind: "pr-visualizer/handoff", schemaVersion: 1,
      pr: { url: w.pr.url, headSha: "deadbeef" },
      narrative: { generator: "skill", files: { "src/components/copy-button.tsx": { why: { text: "x", source: "ai" } }, "not/in/pr.ts": { why: { text: "y", source: "ai" } } } },
      gates: [{ id: "secrets", name: "Secrets", status: "clear", tool: "gitleaks 8.18", rule: "default", findings: [] }],
    }));
    expect(imp.type).toBe("handoff");
    if (imp.type !== "handoff") return;
    const out = applyHandoff(w, imp.h);
    expect(Object.keys(out.narrative!.files)).toEqual(["src/components/copy-button.tsx"]);
    expect(out.gates.find((g) => g.id === "secrets")!.tool).toBe("gitleaks 8.18");
    expect(out.limits[0]).toMatch(/written for commit deadbee/);
  });
  it("rejects random JSON", () => {
    expect(() => parseImport('{"a":1}')).toThrow(/Not a PR Visualizer file/);
    expect(parseImport(JSON.stringify(analyze(gd as unknown as RawBundle))).type).toBe("walkthrough");
  });
});
