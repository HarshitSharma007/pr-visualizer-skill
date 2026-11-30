import { fetchBaseContent, fetchHeadContent } from "./github";
import type { PRMeta, RawBundle } from "./types";

/** File contents kept out of the walkthrough JSON (it stays small); filled from bundles or fetched on demand. */
const cache = new Map<string, Promise<string | null>>();
const k = (sha: string, path: string) => `${sha}:${path}`;

export function primeContents(bundle: RawBundle) {
  for (const [path, c] of Object.entries(bundle.contents)) {
    if (c.head !== undefined) cache.set(k(bundle.pr.headSha, path), Promise.resolve(c.head));
    if (c.base !== undefined) cache.set(k(bundle.pr.baseSha, path), Promise.resolve(c.base));
  }
}

function token() {
  try {
    return localStorage.getItem("prviz:gh-token") || undefined;
  } catch {
    return undefined;
  }
}

export function getContent(pr: PRMeta, path: string, side: "base" | "head"): Promise<string | null> {
  const key = k(side === "base" ? pr.baseSha : pr.headSha, path);
  if (!cache.has(key)) cache.set(key, side === "base" ? fetchBaseContent(pr, path, token()) : fetchHeadContent(pr, path, token()));
  return cache.get(key)!;
}
