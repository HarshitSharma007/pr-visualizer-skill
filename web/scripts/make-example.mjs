#!/usr/bin/env node
// Build an offline RawBundle for an example PR from a local git clone, so the example
// gallery works without hitting the GitHub API.
//
// usage: node scripts/make-example.mjs <repo-dir> <base-sha> <head-sha> <meta.json> <out.json>
//   meta.json holds the PR metadata fields that git does not know (title, body, number, …).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [repoDir, baseSha, headSha, metaPath, outPath] = process.argv.slice(2);
if (!outPath) {
  console.error("usage: make-example.mjs <repo-dir> <base-sha> <head-sha> <meta.json> <out.json>");
  process.exit(1);
}
const git = (...args) => execFileSync("git", ["-C", repoDir, ...args], { encoding: "utf8", maxBuffer: 64 << 20 });
const meta = JSON.parse(readFileSync(metaPath, "utf8"));

const numstat = git("diff", "--numstat", "--find-renames", baseSha, headSha).trim().split("\n").filter(Boolean);
const nameStatus = git("diff", "--name-status", "--find-renames", baseSha, headSha).trim().split("\n").filter(Boolean);
const statusOf = {};
for (const l of nameStatus) {
  const [s, a, b] = l.split("\t");
  const code = s[0];
  statusOf[b ?? a] = { status: { A: "added", D: "removed", M: "modified", R: "renamed", C: "copied" }[code] ?? "modified", prev: b ? a : undefined };
}

const files = numstat.map((l) => {
  const [add, del, ...rest] = l.split("\t");
  const filename = rest.join("\t").replace(/^.*\{.* => (.*)\}.*$/, "$1");
  const st = statusOf[filename] ?? { status: "modified" };
  let patch = git("diff", "--unified=3", "--find-renames", baseSha, headSha, "--", ...(st.prev ? [st.prev, filename] : [filename]));
  // GitHub's `patch` field is the diff body starting at the first hunk.
  const i = patch.indexOf("\n@@");
  patch = i === -1 ? undefined : patch.slice(i + 1).replace(/\n$/, "");
  return { filename, previous_filename: st.prev, status: st.status, additions: +add || 0, deletions: +del || 0, patch };
});

const tree = git("ls-tree", "-r", "--name-only", headSha).trim().split("\n");
const contents = {};
const show = (sha, p) => {
  try {
    return git("show", `${sha}:${p}`);
  } catch {
    return null;
  }
};
for (const f of files) contents[f.filename] = { head: f.status === "removed" ? null : show(headSha, f.filename), base: f.status === "added" ? null : show(baseSha, f.previous_filename ?? f.filename) };
for (const t of meta.extraContents ?? []) contents[t] = { head: show(headSha, t) };

const additions = files.reduce((a, f) => a + f.additions, 0);
const deletions = files.reduce((a, f) => a + f.deletions, 0);
const bundle = {
  pr: { ...meta.pr, baseSha, headSha, additions, deletions, changedFiles: files.length },
  files,
  tree,
  contents,
  checks: null,
  notes: meta.notes ?? [],
};
writeFileSync(outPath, JSON.stringify(bundle, null, 1));
console.log(`wrote ${outPath}: ${files.length} files, +${additions} −${deletions}, tree ${tree.length}`);
