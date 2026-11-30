import type { ImportEdge } from "./types";

const JS_RES = [
  /^\s*import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/,
  /^\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+["']([^"']+)["']/,
  /\brequire\(\s*["']([^"']+)["']\s*\)/,
  /\bimport\(\s*["']([^"']+)["']\s*\)/,
];
const PY_RES = [/^\s*from\s+([.\w]+)\s+import\s+/, /^\s*import\s+([\w.]+)/];

/**
 * Pull import specifiers out of source text. Regex-level parsing: it reads real import
 * statements (so edges are facts about the file), but multi-line `import {\n a,\n} from "x"`
 * is handled by joining the statement first.
 */
export function extractImports(path: string, src: string): { specifier: string; line: number }[] {
  const out: { specifier: string; line: number }[] = [];
  const lines = src.split("\n");
  const isPy = /\.py$/.test(path);
  const isJs = /\.([cm]?[jt]sx?|vue|svelte)$/.test(path);
  if (!isPy && !isJs) return out;
  for (let i = 0; i < lines.length; i++) {
    let text = lines[i];
    if (isJs && /^\s*(import\b|export\s*[{*])/.test(text) && !/["']/.test(text)) {
      // multi-line statement — join until the line holding the module string
      let j = i;
      while (j + 1 < lines.length && j - i < 40 && !/["']/.test(lines[j])) text += " " + lines[++j];
    }
    for (const re of isPy ? PY_RES : JS_RES) {
      const m = re.exec(text);
      if (m) {
        out.push({ specifier: m[1], line: i + 1 });
        break;
      }
    }
  }
  return out;
}

const EXTS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte", "/index.ts", "/index.tsx", "/index.js", "/index.jsx", ".py", "/__init__.py"];

function normalize(parts: string[]) {
  const out: string[] = [];
  for (const p of parts) {
    if (p === "" || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.join("/");
}

/** Resolve a specifier to a repo path using the head tree. */
export function resolveImport(
  fromPath: string,
  spec: string,
  tree: Set<string> | null,
): { to: string; resolved: boolean; viaAlias: boolean } {
  const dir = fromPath.split("/").slice(0, -1);
  const candidates: { base: string; alias: boolean }[] = [];
  if (spec.startsWith(".")) {
    if (/\.py$/.test(fromPath) && !spec.includes("/")) {
      // python relative: from .foo import x / from ..pkg import y
      const dots = spec.match(/^\.+/)![0].length;
      const rest = spec.slice(dots).replace(/\./g, "/");
      candidates.push({ base: normalize([...dir.slice(0, dir.length - (dots - 1)), ...rest.split("/")]), alias: false });
    } else candidates.push({ base: normalize([...dir, ...spec.split("/")]), alias: false });
  } else if (/^[~@#]\//.test(spec)) {
    const rest = spec.slice(2);
    candidates.push({ base: "src/" + rest, alias: true }, { base: rest, alias: true }, { base: "app/" + rest, alias: true });
  } else if (/\.py$/.test(fromPath)) {
    candidates.push({ base: spec.replace(/\./g, "/"), alias: false }, { base: "src/" + spec.replace(/\./g, "/"), alias: false });
  } else {
    return { to: spec, resolved: false, viaAlias: false }; // package import
  }
  if (!tree) return { to: candidates[0].base, resolved: false, viaAlias: candidates[0].alias };
  for (const c of candidates) for (const e of EXTS) if (tree.has(c.base + e)) return { to: c.base + e, resolved: true, viaAlias: c.alias };
  return { to: candidates[0].base, resolved: false, viaAlias: candidates[0].alias };
}

export function buildEdges(path: string, src: string, tree: Set<string> | null): ImportEdge[] {
  return extractImports(path, src).map(({ specifier, line }) => {
    const r = resolveImport(path, specifier, tree);
    return {
      from: path,
      to: r.to,
      specifier,
      line,
      resolved: r.resolved,
      source: r.resolved && !r.viaAlias ? "verified" : "heuristic",
    };
  });
}
