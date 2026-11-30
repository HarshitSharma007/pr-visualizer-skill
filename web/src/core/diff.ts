import type { ChangedSymbol, DiffLine, Hunk } from "./types";

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

/** Parse a GitHub `patch` field (unified diff body without file headers) into hunks. */
export function parsePatch(patch: string | undefined): Hunk[] {
  if (!patch) return [];
  const hunks: Hunk[] = [];
  let cur: Hunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  for (const raw of patch.replace(/\n$/, "").split("\n")) {
    const m = HUNK_RE.exec(raw);
    if (m) {
      cur = {
        header: raw,
        oldStart: +m[1],
        oldLines: m[2] === undefined ? 1 : +m[2],
        newStart: +m[3],
        newLines: m[4] === undefined ? 1 : +m[4],
        context: m[5] ?? "",
        lines: [],
      };
      oldNo = cur.oldStart;
      newNo = cur.newStart;
      hunks.push(cur);
      continue;
    }
    if (!cur) continue;
    const c = raw[0];
    let line: DiffLine;
    if (c === "+") line = { kind: "add", text: raw.slice(1), newNo: newNo++ };
    else if (c === "-") line = { kind: "del", text: raw.slice(1), oldNo: oldNo++ };
    else if (c === "\\") line = { kind: "meta", text: raw };
    else line = { kind: "ctx", text: raw.slice(1), oldNo: oldNo++, newNo: newNo++ };
    cur.lines.push(line);
  }
  return hunks;
}

/** Head-file line span touched by the diff (first hunk start → last hunk end). */
export function changedSpan(hunks: Hunk[]): [number, number] | undefined {
  if (!hunks.length) return undefined;
  const first = hunks[0].newStart;
  const last = hunks[hunks.length - 1];
  return [first, Math.max(first, last.newStart + last.newLines - 1)];
}

const SYMBOL_RES: RegExp[] = [
  /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)/,
  /\bclass\s+([A-Za-z_$][\w$]*)/,
  /\bdef\s+([A-Za-z_]\w*)/,
  /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  /\bfn\s+([A-Za-z_]\w*)/,
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/,
  /\b(?:interface|type|struct|enum)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:public|private|protected|static|async|\s)*([A-Za-z_$][\w$]*)\s*\(/,
];

/**
 * Changed symbols from hunk headers. This is the SKILL.md Step 3 fallback (no AST):
 * every symbol is a heuristic and the UI labels it "inferred — verify".
 */
export function symbolsFromHunks(hunks: Hunk[]): ChangedSymbol[] {
  const out: ChangedSymbol[] = [];
  const seen = new Set<string>();
  for (const h of hunks) {
    const ctx = h.context.trim();
    if (!ctx) continue;
    for (const re of SYMBOL_RES) {
      const m = re.exec(ctx);
      if (m && !["if", "for", "while", "switch", "return", "catch"].includes(m[1])) {
        if (!seen.has(m[1])) {
          seen.add(m[1]);
          out.push({ name: m[1], line: h.newStart, source: "heuristic" });
        }
        break;
      }
    }
  }
  return out;
}

const DEF_RES: RegExp[] = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[(<]/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/,
  /^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/,
  /^\s*class\s+([A-Za-z_]\w*)\s*[(:]/,
  /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/,
];

/**
 * Definitions that appear on added lines: `def query(…)`, `export function foo(…)`.
 * These are read straight off the diff, so they are facts ("verified") — unlike hunk headers.
 */
export function definitionsAdded(hunks: Hunk[]): ChangedSymbol[] {
  const out: ChangedSymbol[] = [];
  const seen = new Set<string>();
  for (const h of hunks)
    for (const l of h.lines) {
      if (l.kind !== "add") continue;
      for (const re of DEF_RES) {
        const m = re.exec(l.text);
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          out.push({ name: m[1], line: l.newNo!, source: "verified" });
          break;
        }
      }
    }
  return out;
}

export const CODE_FILE = /\.([cm]?[jt]sx?|py|go|rb|rs|java|kt|kts|swift|cs|php|vue|svelte|scala|c|cc|cpp|h|hpp|m|mm|dart|ex|exs|lua|sh)$/i;

/** Added lines with their head line numbers — what the gates scan. */
export function addedLines(hunks: Hunk[]): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  for (const h of hunks) for (const l of h.lines) if (l.kind === "add") out.push({ text: l.text, line: l.newNo! });
  return out;
}

export function removedLines(hunks: Hunk[]): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  for (const h of hunks) for (const l of h.lines) if (l.kind === "del") out.push({ text: l.text, line: l.oldNo! });
  return out;
}
