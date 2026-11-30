import type { AnalyzedFile, ImportEdge, Walkthrough } from "./types";

/**
 * Story-map layers. Assigned from the file path — a heuristic, and labelled as one in the UI.
 * Columns read left → right the way a request flows: what the user sees → logic → server → data.
 */
export const LAYERS = [
  { id: "ui", name: "User interface", hint: "components, pages, views, styles" },
  { id: "state", name: "State & hooks", hint: "hooks, stores, context" },
  { id: "logic", name: "Logic & services", hint: "lib, services, utils, core" },
  { id: "api", name: "API & server", hint: "routes, handlers, controllers" },
  { id: "data", name: "Data", hint: "models, schema, migrations, queries" },
  { id: "tests", name: "Tests", hint: "test & spec files" },
  { id: "infra", name: "Config & docs", hint: "config, CI, docs, build" },
] as const;
export type LayerId = (typeof LAYERS)[number]["id"];

export function layerOf(path: string, isTest = false): LayerId {
  const p = path.toLowerCase();
  if (isTest) return "tests";
  if (/(^|\/)(migrations?|db|database|models?|schema|entities|prisma|sql|repositories|repository|dao)(\/|\.|$)|\.sql$|schema\.prisma$/.test(p)) return "data";
  if (/(^|\/)(api|apis|routes?|routers?|server|handlers?|controllers?|endpoints?|resolvers?|middlewares?|graphql|rpc|trpc|actions)(\/|\.|$)|(^|\/)route\.[jt]s$/.test(p)) return "api";
  if (/(^|\/)(hooks?|stores?|state|context|contexts|redux|slices?|atoms?|signals?)(\/|$)|(^|\/)use[A-Z]/.test(path)) return "state";
  if (/(^|\/)(components?|pages?|views?|screens?|layouts?|ui|widgets?|templates?|styles?|app)(\/|$)|\.(tsx|jsx|vue|svelte|css|scss|less|html)$/.test(p)) return "ui";
  if (/\.(md|mdx|rst|txt)$|(^|\/)(docs?|\.github|\.circleci|scripts?)\/|(^|\/)[^/]+\.(json|ya?ml|toml|ini|cfg|lock)$|(^|\/)(dockerfile|makefile)$|\.config\.[cm]?[jt]s$|(^|\/)\.[^/]+$/.test(p)) return "infra";
  return "logic";
}

export interface MapNode {
  id: string; // path
  label: string;
  layer: LayerId;
  col: string;
  changed: boolean;
  file?: AnalyzedFile;
  groupNumber?: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface MapEdge {
  from: string;
  to: string;
  source: ImportEdge["source"];
  line: number;
}
export interface StoryMap {
  nodes: MapNode[];
  edges: MapEdge[];
  columns: { id: string; name: string; x: number; w: number }[];
  /** "layer" = UI → data columns; "directory" = one column per package (when one layer dominates) */
  mode: "layer" | "directory";
  width: number;
  height: number;
  hiddenNeighbours: number;
}

const NODE_W = 188;
const NODE_H = 64;
const COL_GAP = 70;
const ROW_GAP = 22;
const TOP = 70;
const PAD = 28;
const MAX_NEIGHBOURS = 6;
const MAX_ROWS = 7;

/**
 * Deterministic layout (SKILL.md Step 5: never model-placed): one column per layer, rows ordered
 * by group then by the average row of each node's neighbours (one barycentre pass).
 * Nodes = changed non-mechanical files + unchanged files they import/are imported by (capped).
 */
export function buildStoryMap(w: Walkthrough): StoryMap {
  const changed = w.files.filter((f) => f.bucket !== "mechanical");
  const changedSet = new Set(changed.map((f) => f.filename));
  const groupNo = new Map(w.groups.flatMap((g) => g.files.map((p) => [p, g.number] as const)));

  const edges: MapEdge[] = [];
  const neighbourScore = new Map<string, number>();
  const seenEdge = new Set<string>();
  const pushEdge = (e: ImportEdge) => {
    if (!e.resolved) return;
    const k = `${e.from}→${e.to}`;
    if (seenEdge.has(k) || e.from === e.to) return;
    seenEdge.add(k);
    edges.push({ from: e.from, to: e.to, source: e.source, line: e.line });
    for (const p of [e.from, e.to]) if (!changedSet.has(p)) neighbourScore.set(p, (neighbourScore.get(p) ?? 0) + 1);
  };
  for (const f of changed) {
    f.imports.forEach(pushEdge);
    f.importedBy.forEach(pushEdge);
  }
  const neighbours = [...neighbourScore.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const keptNeighbours = new Set(neighbours.slice(0, MAX_NEIGHBOURS).map(([p]) => p));
  const visible = new Set([...changedSet, ...keptNeighbours]);
  const keptEdges = edges.filter((e) => visible.has(e.from) && visible.has(e.to));

  const byPath = new Map(w.files.map((f) => [f.filename, f]));
  const base = [...visible].map((p) => {
    const f = byPath.get(p);
    const isTest = f?.isTest ?? /(\.|_)(test|spec)\.|(^|\/)(__tests__|tests?)\//.test(p);
    return { id: p, label: p.split("/").pop()!, layer: layerOf(p, isTest), changed: changedSet.has(p), file: f, groupNumber: groupNo.get(p), w: NODE_W, h: NODE_H };
  });
  // duplicate basenames get their parent folder: sansio/app.py vs flask/app.py
  const seenNames = new Map<string, number>();
  for (const n of base) seenNames.set(n.label, (seenNames.get(n.label) ?? 0) + 1);
  for (const n of base) if (seenNames.get(n.label)! > 1) n.label = n.id.split("/").slice(-2).join("/");

  // Column scheme. Layers tell the request story; but when the change lives almost entirely in one
  // layer (a library refactor), columns by package directory are far more informative.
  const changedLayers = new Set(base.filter((n) => n.changed && n.layer !== "tests" && n.layer !== "infra").map((n) => n.layer));
  const mode: StoryMap["mode"] = changedLayers.size <= 1 && base.filter((n) => n.changed).length > 6 ? "directory" : "layer";
  const dirOf = (p: string) => p.split("/").slice(0, -1).join("/") || "(root)";
  let colDefs: { id: string; name: string }[];
  let colOf: (n: (typeof base)[number]) => string;
  if (mode === "layer") {
    colDefs = LAYERS.filter((l) => base.some((n) => n.layer === l.id)).map((l) => ({ id: l.id, name: l.name }));
    colOf = (n) => n.layer;
  } else {
    const special = (n: (typeof base)[number]) => (n.layer === "tests" || n.layer === "infra" ? n.layer : null);
    const dirCount = new Map<string, number>();
    for (const n of base) if (!special(n)) dirCount.set(dirOf(n.id), (dirCount.get(dirOf(n.id)) ?? 0) + Number(n.changed) * 10 + 1);
    const dirs = [...dirCount.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);
    const keep = dirs.slice(0, 4);
    const other = dirs.length > 4;
    colOf = (n) => special(n) ?? (keep.includes(dirOf(n.id)) ? dirOf(n.id) : "(other)");
    keep.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
    colDefs = [
      ...keep.map((d) => ({ id: d, name: d.split("/").slice(-2).join("/") + "/" })),
      ...(other ? [{ id: "(other)", name: "other folders" }] : []),
      ...(["tests", "infra"] as const).filter((l) => base.some((n) => colOf(n) === l)).map((l) => ({ id: l, name: LAYERS.find((x) => x.id === l)!.name })),
    ];
  }
  const raw = base.map((n) => ({ ...n, col: colOf(n) }));

  // initial order: changed first, by group, then path
  const cols = colDefs.map((c) =>
    raw.filter((n) => n.col === c.id).sort((a, b) => Number(b.changed) - Number(a.changed) || (a.groupNumber ?? 99) - (b.groupNumber ?? 99) || a.id.localeCompare(b.id)),
  );
  // one barycentre pass so connected nodes line up
  const rowOf = new Map<string, number>();
  cols.forEach((col) => col.forEach((n, i) => rowOf.set(n.id, i)));
  const adj = new Map<string, string[]>();
  for (const e of keptEdges) {
    adj.set(e.from, [...(adj.get(e.from) ?? []), e.to]);
    adj.set(e.to, [...(adj.get(e.to) ?? []), e.from]);
  }
  for (const col of cols) {
    const bary = (id: string) => {
      const ns = adj.get(id) ?? [];
      return ns.length ? ns.reduce((a, x) => a + (rowOf.get(x) ?? 0), 0) / ns.length : rowOf.get(id)!;
    };
    col.sort((a, b) => Number(b.changed) - Number(a.changed) || bary(a.id) - bary(b.id));
    col.forEach((n, i) => rowOf.set(n.id, i));
  }

  // long columns wrap into sub-columns so the map stays wide rather than endlessly tall
  const nodes: MapNode[] = [];
  const columns: StoryMap["columns"] = [];
  let x = PAD;
  let maxRows = 0;
  cols.forEach((col, ci) => {
    const sub = Math.max(1, Math.ceil(col.length / MAX_ROWS));
    const rows = Math.ceil(col.length / sub);
    const cw = sub * NODE_W + (sub - 1) * 24;
    columns.push({ id: colDefs[ci].id, name: colDefs[ci].name, x, w: cw });
    col.forEach((n, i) => nodes.push({ ...n, x: x + Math.floor(i / rows) * (NODE_W + 24), y: TOP + (i % rows) * (NODE_H + ROW_GAP) }));
    maxRows = Math.max(maxRows, rows);
    x += cw + COL_GAP;
  });
  return {
    nodes,
    edges: keptEdges,
    columns,
    mode,
    width: x - COL_GAP + PAD,
    height: TOP + maxRows * (NODE_H + ROW_GAP) + PAD,
    hiddenNeighbours: Math.max(0, neighbours.length - MAX_NEIGHBOURS),
  };
}
