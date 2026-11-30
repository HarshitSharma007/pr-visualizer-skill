/**
 * walkthrough.json — the contract between the PR Visualizer skill and PR Visualizer Web.
 *
 * The skill (running inside a coding agent) or the web app's own engine produces a Walkthrough.
 * The web app renders it. Every human-readable claim carries a Provenance so the UI can always
 * show where it came from. See ../../schema/walkthrough.schema.md for the prose spec.
 */

export const SCHEMA_VERSION = 1;

/**
 * Where a claim came from. The UI shows one badge per value:
 *  - verified   — computed from the GitHub API / the real diff / parsed source. A fact.
 *  - author     — stated by the PR author (PR body or commit message). Their claim, not checked.
 *  - heuristic  — deterministic rule that can be wrong (naming match, hunk header, path alias).
 *  - ai         — written by a model. An explanation, not evidence.
 *  - not-run    — the check that would produce this did not run. Never shown as a pass.
 */
export type Provenance = "verified" | "author" | "heuristic" | "ai" | "not-run";

export interface Claim {
  text: string;
  source: Provenance;
  /** file:line references or other pointers that back the claim. */
  evidence?: string[];
}

export interface PRMeta {
  owner: string;
  repo: string;
  number: number;
  url: string;
  title: string;
  body: string;
  author: string;
  authorAvatar?: string;
  state: "open" | "closed" | "merged";
  draft?: boolean;
  baseRef: string;
  headRef: string;
  baseSha: string;
  headSha: string;
  /** owner/repo that holds the head commit (differs for forks). */
  headRepo: string;
  createdAt: string;
  mergedAt?: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  commits?: number;
}

export type FileStatus = "added" | "removed" | "modified" | "renamed" | "copied" | "changed" | "unchanged";

/** A file exactly as GitHub's listFiles returns it (subset). */
export interface RawFile {
  filename: string;
  previous_filename?: string;
  status: FileStatus;
  additions: number;
  deletions: number;
  patch?: string;
}

export type Bucket = "core" | "supporting" | "mechanical";

export type LineKind = "add" | "del" | "ctx" | "meta";
export interface DiffLine {
  kind: LineKind;
  text: string;
  oldNo?: number;
  newNo?: number;
}
export interface Hunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  /** Text after the second @@ — git's guess at the enclosing function/class. */
  context: string;
  lines: DiffLine[];
}

export interface ChangedSymbol {
  name: string;
  /** head line where the hunk starts */
  line: number;
  source: Provenance; // "heuristic" — from hunk headers, verify
}

export interface ImportEdge {
  from: string;
  /** resolved repo path if we could resolve it, else the raw specifier */
  to: string;
  specifier: string;
  line: number;
  resolved: boolean;
  /** verified = relative path that exists in the tree; heuristic = resolved through a path alias guess */
  source: Provenance;
}

export interface AnalyzedFile extends RawFile {
  bucket: Bucket;
  bucketReason: string;
  language: string;
  isTest: boolean;
  sensitive: string[];
  hunks: Hunk[];
  /** head-file line span touched by the diff, e.g. [104, 179] */
  changedSpan?: [number, number];
  symbols: ChangedSymbol[];
  groupId?: string;
  imports: ImportEdge[];
  /** files (in this PR or tests we fetched) that import this file */
  importedBy: ImportEdge[];
  patchMissing: boolean;
}

export interface Group {
  id: string;
  number: number;
  name: string;
  reason: Claim;
  files: string[];
}

export type GateStatus = "clear" | "check" | "blocker" | "not-run";
export interface GateFinding {
  text: string;
  evidence: string; // file:line
}
export interface Gate {
  id: string;
  name: string;
  status: GateStatus;
  /** which tool/rule actually ran */
  tool: string;
  rule: string;
  findings: GateFinding[];
  note?: string;
}

export interface TestReport {
  testFilesInPR: string[];
  /** source file -> test files that cover it by naming or import */
  matches: { source: string; tests: { path: string; inPR: boolean; how: "naming" | "import"; source: Provenance }[] }[];
  /** core/supporting source files with no test found */
  gaps: string[];
  ci: { status: "success" | "failure" | "pending" | "none" | "not-run"; summary: string; runs: { name: string; conclusion: string | null; url?: string }[] };
  coverage: Claim;
}

export interface StoryStep {
  title: string;
  text: Claim;
  files: string[];
}

export interface FileCard {
  why: Claim;
  input: Claim;
  thisFile: Claim;
  result: Claim;
  distinction: Claim;
}

export interface Narrative {
  generator: string; // e.g. "pr-visualizer skill", "claude-sonnet-5-5 via PR Visualizer Web"
  intent?: Claim;
  /** Optional better group names / reasons, keyed by group id */
  groups?: Record<string, { name?: string; reason?: Claim }>;
  story?: StoryStep[];
  files: Record<string, FileCard>;
  appDemo?: { kind: "screenshot" | "mock" | "diagram-only" | "none"; before?: Claim; after?: Claim; note?: string };
  facts?: Claim[];
}

export interface Walkthrough {
  schemaVersion: number;
  generatedAt: string;
  generator: "web" | "skill";
  pr: PRMeta;
  files: AnalyzedFile[];
  groups: Group[];
  gates: Gate[];
  tests: TestReport;
  size: { lines: number; overThreshold: boolean; largeMode: boolean; mechanicalCount: number; supportingCount: number; coreCount: number };
  narrative?: Narrative;
  /** honest notes about what the engine could not do on this run */
  limits: string[];
}

/** Everything the engine needs. Built either from the live GitHub API or from an offline bundle. */
export interface RawBundle {
  pr: PRMeta;
  files: RawFile[];
  /** every path in the head tree; null when unavailable (e.g. API truncated or rate limited) */
  tree: string[] | null;
  /** fetched file contents keyed by path */
  contents: Record<string, { head?: string | null; base?: string | null }>;
  checks: { name: string; conclusion: string | null; status: string; url?: string }[] | null;
  notes?: string[];
}
