import { afterEach, describe, expect, it, vi } from "vitest";
import gd from "../examples/gitdiagram-205.bundle.json";
import { analyze } from "./analyze";
import { fetchBundle, GitHubError } from "./github";
import type { RawBundle } from "./types";

const b = gd as unknown as RawBundle;
const json = (x: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(x), { status, headers });

afterEach(() => vi.unstubAllGlobals());

describe("fetchBundle (live path, GitHub mocked)", () => {
  it("builds a bundle from the REST API and analyzes it", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.endsWith("/pulls/205")) return json({ html_url: b.pr.url, title: b.pr.title, body: b.pr.body, user: { login: "a" }, state: "closed", merged_at: "2026-01-01", base: { ref: "main", sha: b.pr.baseSha }, head: { ref: "x", sha: b.pr.headSha, repo: { full_name: "ahmedkhaleel2004/gitdiagram" } }, created_at: "", additions: 38, deletions: 36, changed_files: 3, commits: 1 });
      if (url.includes("/files?")) return json(b.files);
      if (url.includes("/git/trees/")) return json({ tree: b.tree!.map((path) => ({ path, type: "blob" })), truncated: false });
      if (url.includes("/check-runs")) return json({ check_runs: [{ name: "test", conclusion: "success", status: "completed", html_url: "u" }] });
      if (url.startsWith("https://raw.githubusercontent.com/")) {
        const path = decodeURIComponent(url.split(b.pr.headSha + "/")[1]);
        const c = b.contents[path]?.head;
        return c ? new Response(c) : new Response("", { status: 404 });
      }
      return json({}, 404);
    });
    const bundle = await fetchBundle({ owner: "ahmedkhaleel2004", repo: "gitdiagram", number: 205 }, undefined, () => {});
    const w = analyze(bundle);
    expect(w.pr.state).toBe("merged");
    expect(w.files).toHaveLength(3);
    expect(w.tests.ci.status).toBe("success");
    expect(w.files.find((f) => f.filename.endsWith("main-card.tsx"))!.importedBy.map((e) => e.from)).toContain("src/components/main-card.test.tsx");
    expect(calls.some((c) => c.includes("main-card.test.tsx"))).toBe(true); // related test fetched by naming
  });
  it("turns an exhausted rate limit into a helpful error", async () => {
    vi.stubGlobal("fetch", async () => json({}, 403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 600) }));
    await expect(fetchBundle({ owner: "a", repo: "b", number: 1 }, undefined, () => {})).rejects.toMatchObject({ kind: "rate-limit" });
    await expect(fetchBundle({ owner: "a", repo: "b", number: 1 }, undefined, () => {})).rejects.toBeInstanceOf(GitHubError);
  });
});
