import type { Bucket, RawFile } from "./types";

/** SKILL.md Step 2 — triage rules, ported literally. */

const LOCKFILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Pipfile.lock", "poetry.lock", "Gemfile.lock",
  "go.sum", "Cargo.lock", "composer.lock", "bun.lockb", "bun.lock", "uv.lock", "mix.lock", "Podfile.lock",
]);
const BINARY_EXT = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|svg|mp4|mov|webm|mp3|wav|woff2?|ttf|otf|eot|pdf|zip|gz|tgz|jar|exe|dll|so|dylib|bin|wasm)$/i;
const GENERATED = /(^|\/)(generated|__generated__|gen)\/|\.generated\.|\.g\.dart$|\.pb\.go$|_pb2(_grpc)?\.py$|\.min\.(js|css)$|(^|\/)dist\/|(^|\/)build\//;
const VENDORED = /(^|\/)(vendor|third_party|third-party|node_modules|bower_components)\//;
const SNAPSHOT = /(^|\/)__snapshots__\/|\.snap$/;

const TEST_RE = /(^|\/)(tests?|__tests__|spec|specs|e2e|cypress|playwright)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(py|go|rb|rs)$|_spec\.rb$|Tests?\.(java|kt|cs|swift)$/;
const DOC_RE = /\.(md|mdx|rst|txt|adoc)$|(^|\/)(docs?|documentation)\//i;
const CONFIG_RE = /\.(json|ya?ml|toml|ini|cfg|conf|properties|editorconfig|env\.example)$|(^|\/)\.[^/]+$|\.config\.[cm]?[jt]s$|(^|\/)(Dockerfile|Makefile|Procfile)$/;

/** Whole path segments / file stems only — `tokenizer` and `pricing.md` do not count. */
export const SENSITIVE = [
  "auth", "authn", "authz", "oauth", "login", "session", "sessions", "password", "passwords",
  "payment", "payments", "billing", "invoice", "invoices", "price", "prices", "checkout",
  "migration", "migrations", "migrate", "schema", "token", "tokens", "secret", "secrets",
  "crypto", "permission", "permissions", "acl", "rbac", "security", "lock", "mutex", "concurrency",
];

export function sensitiveHits(path: string): string[] {
  const parts = path.split("/");
  const stem = (parts.pop() ?? "").split(".")[0].toLowerCase();
  const segs = [...parts.map((p) => p.toLowerCase()), stem];
  return SENSITIVE.filter((k) => segs.includes(k));
}

export function isTestPath(path: string) {
  return TEST_RE.test(path);
}

export function languageOf(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    ts: "TypeScript", tsx: "TypeScript (React)", js: "JavaScript", jsx: "JavaScript (React)", mjs: "JavaScript", cjs: "JavaScript",
    py: "Python", go: "Go", rb: "Ruby", rs: "Rust", java: "Java", kt: "Kotlin", swift: "Swift", cs: "C#", php: "PHP",
    c: "C", h: "C", cpp: "C++", hpp: "C++", css: "CSS", scss: "SCSS", html: "HTML", vue: "Vue", svelte: "Svelte",
    sql: "SQL", md: "Markdown", mdx: "MDX", json: "JSON", yml: "YAML", yaml: "YAML", toml: "TOML", sh: "Shell", prisma: "Prisma",
  };
  return map[ext] ?? (ext ? ext.toUpperCase() : "Text");
}

export function triage(f: RawFile): { bucket: Bucket; reason: string; sensitive: string[]; isTest: boolean } {
  const name = f.filename.split("/").pop() ?? f.filename;
  const lines = f.additions + f.deletions;
  const isTest = isTestPath(f.filename);
  const sensitive = sensitiveHits(f.filename);

  if (LOCKFILES.has(name)) return { bucket: "mechanical", reason: "Lockfile", sensitive, isTest };
  if (SNAPSHOT.test(f.filename)) return { bucket: "mechanical", reason: "Test snapshot", sensitive, isTest };
  if (VENDORED.test(f.filename)) return { bucket: "mechanical", reason: "Vendored code", sensitive, isTest };
  if (GENERATED.test(f.filename)) return { bucket: "mechanical", reason: "Generated / build output", sensitive, isTest };
  if (/\.map$/.test(name)) return { bucket: "mechanical", reason: "Source map", sensitive, isTest };
  if (BINARY_EXT.test(name)) return { bucket: "mechanical", reason: "Binary or image asset", sensitive, isTest };

  if (f.status === "renamed" && lines === 0) return { bucket: "supporting", reason: "Pure rename (0 lines changed)", sensitive, isTest };
  if (isTest) return { bucket: "supporting", reason: "Test file", sensitive, isTest };
  if (/\.d\.ts$/.test(name)) return { bucket: "supporting", reason: "Type declarations", sensitive, isTest };
  if (DOC_RE.test(f.filename)) return { bucket: "supporting", reason: "Documentation", sensitive, isTest };
  if (CONFIG_RE.test(f.filename) && !sensitive.length) return { bucket: "supporting", reason: "Config", sensitive, isTest };

  if (sensitive.length) return { bucket: "core", reason: `Sensitive path (${sensitive.join(", ")}) — core at any size`, sensitive, isTest };
  if (lines > 10) return { bucket: "core", reason: `Logic change, ${lines} lines`, sensitive, isTest };
  return { bucket: "supporting", reason: `Small logic change (${lines} ≤ 10 lines)`, sensitive, isTest };
}

export const BUCKET_ORDER: Record<Bucket, number> = { core: 0, supporting: 1, mechanical: 2 };
