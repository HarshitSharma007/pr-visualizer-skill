import { namingMatches } from "./tests";
import { triage, BUCKET_ORDER } from "./triage";
import type { PRMeta, RawBundle, RawFile } from "./types";

export interface PRRef {
  owner: string;
  repo: string;
  number: number;
}

/** SKILL.md Step 1 — tolerate trailing slash, /files, /commits, query strings, owner/repo#123. */
export function parsePrUrl(input: string): PRRef | null {
  const s = input.trim();
  const m =
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/i.exec(s) ||
    /^([\w.-]+)\/([\w.-]+)#(\d+)$/.exec(s);
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/, ""), number: Number(m[3]) };
}

export class GitHubError extends Error {
  kind: "rate-limit" | "not-found" | "auth" | "network" | "other";
  constructor(message: string, kind: GitHubError["kind"]) {
    super(message);
    this.kind = kind;
  }
}

const API = "https://api.github.com";
const MAX_CONTENT_FETCHES = 40;
const MAX_TEST_FETCHES = 12;

async function gh<T>(path: string, token?: string, accept = "application/vnd.github+json"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, {
      headers: { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    throw new GitHubError("Could not reach GitHub. Check your connection.", "network");
  }
  if (res.ok) return (accept.includes("raw") ? await res.text() : await res.json()) as T;
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    const mins = reset ? Math.max(1, Math.round((reset - Date.now()) / 60000)) : null;
    throw new GitHubError(
      `GitHub's rate limit is used up${token ? "" : " (60 requests/hour without a token)"}.${mins ? ` It resets in about ${mins} min.` : ""} Add a GitHub token to keep going.`,
      "rate-limit",
    );
  }
  if (res.status === 404) throw new GitHubError(token ? "PR not found, or your token can't read this repository." : "PR not found. If it's in a private repository, add a GitHub token with read access.", "not-found");
  if (res.status === 401) throw new GitHubError("GitHub rejected the token. Check that it's valid and not expired.", "auth");
  throw new GitHubError(`GitHub returned ${res.status} for ${path}.`, "other");
}

async function fileContent(repoFull: string, sha: string, path: string, token?: string): Promise<string | null> {
  try {
    if (token) return await gh<string>(`/repos/${repoFull}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${sha}`, token, "application/vnd.github.raw+json");
    const res = await fetch(`https://raw.githubusercontent.com/${repoFull}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`);
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function fetchBundle(ref: PRRef, token: string | undefined, onProgress: (msg: string) => void): Promise<RawBundle> {
  const base = `/repos/${ref.owner}/${ref.repo}`;
  const notes: string[] = [];
  onProgress("Fetching pull request");
  const p = await gh<any>(`${base}/pulls/${ref.number}`, token);
  const headRepo: string = p.head?.repo?.full_name ?? `${ref.owner}/${ref.repo}`;
  const pr: PRMeta = {
    owner: ref.owner,
    repo: ref.repo,
    number: ref.number,
    url: p.html_url,
    title: p.title,
    body: p.body ?? "",
    author: p.user?.login ?? "unknown",
    authorAvatar: p.user?.avatar_url,
    state: p.merged_at ? "merged" : p.state,
    draft: p.draft,
    baseRef: p.base.ref,
    headRef: p.head.ref,
    baseSha: p.base.sha,
    headSha: p.head.sha,
    headRepo,
    createdAt: p.created_at,
    mergedAt: p.merged_at,
    additions: p.additions,
    deletions: p.deletions,
    changedFiles: p.changed_files,
    commits: p.commits,
  };

  const files: RawFile[] = [];
  const pages = Math.min(30, Math.ceil(pr.changedFiles / 100) || 1);
  for (let page = 1; page <= pages; page++) {
    onProgress(`Listing changed files${pages > 1 ? ` (page ${page} of ${pages})` : ""}`);
    const batch = await gh<any[]>(`${base}/pulls/${ref.number}/files?per_page=100&page=${page}`, token);
    for (const f of batch) files.push({ filename: f.filename, previous_filename: f.previous_filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch });
    if (batch.length < 100) break;
  }

  onProgress("Reading the repository tree");
  let tree: string[] | null = null;
  try {
    const t = await gh<any>(`/repos/${headRepo}/git/trees/${pr.headSha}?recursive=1`, token);
    tree = (t.tree as any[]).filter((e) => e.type === "blob").map((e) => e.path);
    if (t.truncated) notes.push("The repository tree was truncated by GitHub (very large repo); some imports and tests may be unresolved.");
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "rate-limit") throw e;
    notes.push("Could not read the repository tree.");
  }

  onProgress("Checking CI on the head commit");
  let checks: RawBundle["checks"] = null;
  try {
    const c = await gh<any>(`${base}/commits/${pr.headSha}/check-runs?per_page=100`, token);
    checks = (c.check_runs as any[]).map((r) => ({ name: r.name, conclusion: r.conclusion, status: r.status, url: r.html_url }));
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "rate-limit") notes.push("CI status skipped — rate limit reached.");
    else notes.push("CI status could not be fetched.");
  }

  // Head contents for non-mechanical files (core first) and for tests that look related by name.
  const wanted = files
    .filter((f) => f.status !== "removed")
    .map((f) => ({ f, t: triage(f) }))
    .filter(({ t }) => t.bucket !== "mechanical")
    .sort((a, b) => BUCKET_ORDER[a.t.bucket] - BUCKET_ORDER[b.t.bucket])
    .map(({ f }) => f.filename);
  const toFetch = wanted.slice(0, MAX_CONTENT_FETCHES);
  if (wanted.length > toFetch.length) notes.push(`Read full contents of ${toFetch.length} of ${wanted.length} files (core first) — imports for the rest were not parsed.`);
  if (tree) {
    const changed = new Set(files.map((f) => f.filename));
    const extraTests = new Set<string>();
    for (const path of toFetch) for (const t of namingMatches(path, tree)) if (!changed.has(t)) extraTests.add(t);
    toFetch.push(...[...extraTests].slice(0, MAX_TEST_FETCHES));
  }
  const contents: RawBundle["contents"] = {};
  let done = 0;
  await Promise.all(
    toFetch.map(async (path) => {
      contents[path] = { head: await fileContent(headRepo, pr.headSha, path, token) };
      onProgress(`Reading source files (${++done} of ${toFetch.length})`);
    }),
  );

  return { pr, files, tree, contents, checks, notes };
}

export async function fetchBaseContent(pr: PRMeta, path: string, token?: string) {
  return fileContent(`${pr.owner}/${pr.repo}`, pr.baseSha, path, token);
}
export async function fetchHeadContent(pr: PRMeta, path: string, token?: string) {
  return fileContent(pr.headRepo, pr.headSha, path, token);
}
