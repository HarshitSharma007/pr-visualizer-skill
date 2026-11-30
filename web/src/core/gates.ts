import { addedLines, removedLines } from "./diff";
import type { AnalyzedFile, Gate, GateFinding } from "./types";

/**
 * SKILL.md Step 6 — deterministic safety gates, scoped to lines this PR adds.
 * These are built-in pattern scans that run in the browser. They are named as such on every gate:
 * the real scanners (gitleaks, Semgrep) are reported as "not run" unless the skill supplies results.
 * A gate with no findings is "clear (pattern scan)", never a blanket "pass".
 */

const SECRET_PATTERNS: [RegExp, string][] = [
  [/-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY/, "Private key block"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key id"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/, "GitHub token"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/\bsk-(ant-|proj-|live_)?[A-Za-z0-9_-]{20,}/, "API secret key (sk-…)"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "Google API key"],
  [/\b(api[_-]?key|secret|password|passwd|pwd|access[_-]?token|auth[_-]?token|client[_-]?secret)\b["']?\s*[:=]\s*["'][^"'\s$]{8,}["']/i, "Hard-coded credential assignment"],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]{3,}@[^\s]+/i, "Connection string with inline password"],
];

const ROUTE_PATTERNS = [
  /\b(app|router|server|api)\.(get|post|put|patch|delete|all|route)\s*\(\s*["'`]/,
  /@(app|router|bp|blueprint)\.(route|get|post|put|patch|delete)\(/,
  /@(Get|Post|Put|Patch|Delete|RequestMapping|GetMapping|PostMapping)\(/,
  /export\s+(async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/,
  /\bpath\(\s*["'][^"']*["']\s*,/,
];
const INJECTION_PATTERNS: [RegExp, string][] = [
  [/\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[^;]*(\$\{|["'`]\s*\+|\+\s*["'`]|%s|\{\w+\})/i, "SQL built from string pieces"],
  [/\bf["'](SELECT|INSERT|UPDATE|DELETE)\b/i, "SQL in a Python f-string"],
  [/dangerouslySetInnerHTML|\.innerHTML\s*=|\bv-html\b|\|\s*safe\b/, "Raw HTML injection point"],
  [/\beval\s*\(|new\s+Function\s*\(/, "Dynamic code evaluation"],
  [/\b(exec|execSync|spawn)\s*\(\s*[`"'][^`"']*\$\{|shell\s*=\s*True|os\.system\(/, "Shell command built from input"],
];
const ERROR_PATTERNS: [RegExp, string][] = [
  [/catch\s*(\([^)]*\))?\s*\{\s*\}/, "Empty catch block"],
  [/except(\s+[\w.]+)?(\s+as\s+\w+)?\s*:\s*pass\b/, "except … pass swallows the error"],
  [/\.catch\(\s*\(\s*\)\s*=>\s*(\{\s*\}|null|undefined)\s*\)/, "Promise error silently ignored"],
];

const MIGRATION_PATH = /(^|\/)(migrations?|db\/migrate|alembic|flyway|liquibase)\/|schema\.prisma$|\.sql$/i;
const DEP_FILES: Record<string, RegExp> = {
  "package.json": /^\s*"(@?[\w./-]+)"\s*:\s*"([~^<>=]*\s*\d[\w.\-+]*|workspace:[^"]*|npm:[^"]*|(git\+)?https?:[^"]*|latest|\*)"/,
  "go.mod": /^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/[\w./-]+)\s+v\d/,
  "requirements.txt": /^\s*([A-Za-z0-9_.-]+)\s*(==|>=|~=|<=|>|<|$)/,
  "pyproject.toml": /^\s*"?([A-Za-z0-9_.-]+)\s*(==|>=|~=|\^|=\s*")/,
  Gemfile: /^\s*gem\s+["']([\w-]+)["']/,
  "Cargo.toml": /^\s*([\w-]+)\s*=\s*(["{])/,
};

const DOC_FILE = /\.(md|mdx|rst|txt|adoc|ipynb)$/i;

/**
 * Lines of a source file that are comments or docstrings (Python triple-quoted strings, JS/TS
 * block and line comments). Code examples in docs and docstrings are not code the PR runs.
 */
export function nonCodeLines(path: string, src: string): Set<number> {
  const out = new Set<number>();
  const lines = src.split("\n");
  if (/\.py$/.test(path)) {
    let open: string | null = null;
    lines.forEach((raw, i) => {
      const t = raw.trim();
      if (open) {
        out.add(i + 1);
        if (t.includes(open)) open = null;
        return;
      }
      if (t.startsWith("#")) return void out.add(i + 1);
      const m = /^(?:[rbuRBU]{0,2})("""|\'\'\')/.exec(t) ?? /=\s*(?:[rbuRBU]{0,2})("""|\'\'\')/.exec(t);
      if (m) {
        out.add(i + 1);
        const rest = t.slice(t.indexOf(m[1]) + 3);
        if (!rest.includes(m[1])) open = m[1];
      }
    });
  } else if (/\.([cm]?[jt]sx?|go|java|kt|swift|cs|php|rs|c|cpp|h)$/.test(path)) {
    let block = false;
    lines.forEach((raw, i) => {
      const t = raw.trim();
      if (block) {
        out.add(i + 1);
        if (t.includes("*/")) block = false;
        return;
      }
      if (t.startsWith("//")) return void out.add(i + 1);
      if (t.startsWith("/*")) {
        out.add(i + 1);
        if (!t.includes("*/")) block = true;
      }
    });
  }
  return out;
}

let SKIP: Map<string, Set<number>> = new Map();
function codeAdded(f: AnalyzedFile) {
  const skip = SKIP.get(f.filename);
  return addedLines(f.hunks).filter((l) => !skip?.has(l.line));
}

function scan(files: AnalyzedFile[], patterns: [RegExp, string][]): GateFinding[] {
  const out: GateFinding[] = [];
  for (const f of files) {
    if (f.bucket === "mechanical" || DOC_FILE.test(f.filename)) continue;
    for (const { text, line } of codeAdded(f)) {
      for (const [re, label] of patterns) {
        if (re.test(text)) {
          out.push({ text: label, evidence: `${f.filename}:${line}` });
          break;
        }
      }
    }
  }
  return out;
}

export function runGates(files: AnalyzedFile[], skipLines: Map<string, Set<number>> = new Map()): Gate[] {
  SKIP = skipLines;
  const gates: Gate[] = [];
  const builtIn = "Built-in pattern scan (added lines only)";

  // Secrets
  const secrets = scan(files, SECRET_PATTERNS);
  for (const f of files) if (/(^|\/)\.env(\.[\w-]+)?$/.test(f.filename) && !/\.example$|\.sample$/.test(f.filename) && f.status !== "removed")
    secrets.push({ text: ".env file added or changed", evidence: f.filename });
  gates.push({
    id: "secrets", name: "Secrets / credentials", tool: builtIn, rule: "High-signal token formats, credential assignments, private keys, .env changes",
    status: secrets.length ? "blocker" : "clear", findings: secrets,
    note: "gitleaks / TruffleHog not run in the browser. A secret ever committed is compromised even if later deleted.",
  });

  // Auth on new endpoints
  const routes: GateFinding[] = [];
  for (const f of files) {
    if (f.bucket === "mechanical" || f.isTest || DOC_FILE.test(f.filename)) continue;
    for (const { text, line } of codeAdded(f)) if (ROUTE_PATTERNS.some((r) => r.test(text))) routes.push({ text: "New route/handler — confirm it has an authorization check (not just authentication) and owner checks (IDOR)", evidence: `${f.filename}:${line}` });
  }
  gates.push({
    id: "auth", name: "Auth on new endpoints", tool: builtIn, rule: "Route/handler declarations on added lines",
    status: routes.length ? "check" : "clear", findings: routes,
    note: routes.length ? "Whether a guard sits in the call chain cannot be proven by a pattern scan — review each one." : "No new route declarations matched on added code lines (comments, docstrings and docs are skipped). Frameworks with file-based or decorator-less routing may not be detected.",
  });

  // Injection
  const inj = scan(files.filter((f) => !f.isTest), INJECTION_PATTERNS);
  gates.push({ id: "injection", name: "Input validation / injection", tool: builtIn, rule: "SQL string building, raw HTML sinks, eval, shell built from input", status: inj.length ? "check" : "clear", findings: inj, note: "Semgrep (diff-aware) not run." });

  // Error handling
  const errs = scan(files, ERROR_PATTERNS);
  gates.push({ id: "errors", name: "Error handling", tool: builtIn, rule: "Empty catch, except: pass, silently ignored promise errors", status: errs.length ? "check" : "clear", findings: errs });

  // Migrations
  const mig: GateFinding[] = [];
  for (const f of files) {
    if (!MIGRATION_PATH.test(f.filename)) continue;
    mig.push({ text: `Migration / schema file ${f.status}`, evidence: f.filename });
    for (const { text, line } of addedLines(f.hunks)) {
      if (/NOT\s+NULL/i.test(text) && /DEFAULT/i.test(text)) mig.push({ text: "NOT NULL column with DEFAULT — can lock or rewrite a large table", evidence: `${f.filename}:${line}` });
      if (/CREATE\s+(UNIQUE\s+)?INDEX\b/i.test(text) && !/CONCURRENTLY/i.test(text)) mig.push({ text: "CREATE INDEX without CONCURRENTLY", evidence: `${f.filename}:${line}` });
    }
  }
  gates.push({ id: "migrations", name: "Migrations / schema", tool: builtIn, rule: "Migration paths, schema.prisma, .sql; risky DDL on added lines", status: mig.length ? "check" : "clear", findings: mig });

  // Breaking changes
  const brk: GateFinding[] = [];
  for (const f of files) {
    if (f.bucket === "mechanical" || f.isTest) continue;
    if (f.status === "removed" && /\.([cm]?[jt]sx?|py|go|rb|rs|java|kt)$/.test(f.filename)) brk.push({ text: "Source file removed — anything importing it breaks", evidence: f.filename });
    if (f.status === "renamed") brk.push({ text: `Renamed from ${f.previous_filename} — old import paths break`, evidence: f.filename });
    const added = addedLines(f.hunks).map((l) => l.text);
    for (const { text, line } of removedLines(f.hunks)) {
      const m = /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|type|interface|enum)\s+([A-Za-z_$][\w$]*)(.*)$/.exec(text) || /^def\s+([A-Za-z]\w*)\s*(\(.*)$/.exec(text);
      if (!m) continue;
      const name = m[1];
      const readded = added.find((a) => new RegExp(`\\b(function\\*?|class|const|let|var|type|interface|enum|def)\\s+${name.replace(/\$/g, "\\$")}\\b`).test(a));
      if (!readded) brk.push({ text: `Exported symbol \`${name}\` removed or renamed`, evidence: `${f.filename}:${line} (base)` });
      else if (readded.replace(/\s+/g, "") !== text.replace(/\s+/g, "") && /\(/.test(text)) brk.push({ text: `Signature of \`${name}\` changed`, evidence: `${f.filename}:${line} (base)` });
    }
  }
  gates.push({ id: "breaking", name: "Breaking changes", tool: builtIn, rule: "Removed/renamed files, removed exported symbols, changed exported signatures", status: brk.length ? "check" : "clear", findings: brk, note: "Compares exported declarations line by line; re-exports and API field renames are not traced." });

  // Dependencies
  const deps: GateFinding[] = [];
  for (const f of files) {
    const name = f.filename.split("/").pop()!;
    const re = DEP_FILES[name] ?? (/requirements.*\.txt$/.test(name) ? DEP_FILES["requirements.txt"] : undefined);
    if (!re) continue;
    for (const { text, line } of addedLines(f.hunks)) {
      const m = re.exec(text);
      if (m && !/^(name|version|description|main|module|type|license|private|scripts?|python|edition|go)$/.test(m[1])) deps.push({ text: `Dependency added or bumped: ${m[1]}`, evidence: `${f.filename}:${line}` });
    }
  }
  gates.push({ id: "deps", name: "Dependencies", tool: builtIn, rule: "Added lines in package.json, go.mod, requirements, pyproject, Gemfile, Cargo.toml", status: deps.length ? "check" : "clear", findings: deps, note: deps.length ? "CVE and licence checks not run — a new dependency is a new supply-chain surface." : undefined });

  return gates;
}
