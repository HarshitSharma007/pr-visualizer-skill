import { useMemo, useState } from "react";
import { buildStoryMap, LAYERS, type MapNode } from "../core/layers";
import type { Walkthrough } from "../core/types";
import { BucketChip, ClaimText, Delta, Prov, StatusChip } from "./common";
import type { Ctx } from "./PRView";
import { hashSeed, RoughBox, RoughPath } from "./sketch";

const FILL: Record<string, string> = { added: "#d1fae5", modified: "#fef3c7", changed: "#fef3c7", removed: "#ffe4d6", renamed: "#ede9fe", copied: "#ede9fe" };
const COL_TINT: Record<string, string> = { ui: "#fffbeb", state: "#faf5ff", logic: "#f0fdf4", api: "#fff7ed", data: "#eff6ff", tests: "#fafafa", infra: "#f9fafb" };

function filtered(w: Walkthrough, showInfra: boolean): Walkthrough {
  if (showInfra) return w;
  return { ...w, files: w.files.filter((f) => !(f.bucket === "supporting" && /\.(md|mdx|rst|txt)$|(^|\/)docs?\//i.test(f.filename))) };
}

export function StoryMapView({ ctx }: { ctx: Ctx }) {
  const { w } = ctx;
  const docCount = w.files.filter((f) => f.bucket === "supporting" && /\.(md|mdx|rst|txt)$|(^|\/)docs?\//i.test(f.filename)).length;
  const [showDocs, setShowDocs] = useState(docCount <= 4);
  const [mode, setMode] = useState<"after" | "before">("after");
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [group, setGroup] = useState<number | null>(null);

  const map = useMemo(() => buildStoryMap(filtered(w, showDocs)), [w, showDocs]);
  const byId = useMemo(() => new Map(map.nodes.map((n) => [n.id, n])), [map]);

  const hiddenInMode = (n: MapNode) => (mode === "before" ? n.file?.status === "added" : false);
  const goneInMode = (n: MapNode) => (mode === "after" ? n.file?.status === "removed" : false);
  const focus = hover ?? sel;
  const neighbours = useMemo(() => {
    if (!focus) return null;
    const s = new Set([focus]);
    for (const e of map.edges) {
      if (e.from === focus) s.add(e.to);
      if (e.to === focus) s.add(e.from);
    }
    return s;
  }, [focus, map]);
  const dimNode = (n: MapNode) => (neighbours ? !neighbours.has(n.id) : group !== null ? n.groupNumber !== group : false);

  if (!map.nodes.length)
    return (
      <div className="empty-narr" style={{ margin: "22px 0" }}>
        Only mechanical files changed (lockfiles, generated or binary files), so there's nothing to map. See the Files tab for the list.
      </div>
    );

  const selected = sel ? byId.get(sel) : null;
  return (
    <div className="map-layout">
      <div>
        <div className="maptools">
          <div className="seg" role="group" aria-label="Before or after">
            <button aria-pressed={mode === "before"} onClick={() => setMode("before")}>Before</button>
            <button aria-pressed={mode === "after"} onClick={() => setMode("after")}>After</button>
          </div>
          <div className="groupchips" role="group" aria-label="Highlight a group">
            <button className="chip" aria-pressed={group === null} onClick={() => setGroup(null)}>All groups</button>
            {w.groups.map((g) => (
              <button key={g.id} className="chip" aria-pressed={group === g.number} onClick={() => setGroup(group === g.number ? null : g.number)} title={ctx.groupName(g).name}>
                <b className="hand" style={{ fontSize: 17, lineHeight: 1 }}>{g.number}</b> {ctx.groupName(g).name.slice(0, 28)}
              </button>
            ))}
          </div>
          {docCount > 0 && (
            <label className="chip" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={showDocs} onChange={(e) => setShowDocs(e.target.checked)} /> Docs ({docCount})
            </label>
          )}
        </div>
        <div className="mapcanvas" onClick={() => setSel(null)}>
          <svg width={map.width} height={map.height} viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label={`Story map: ${map.nodes.length} files across ${map.columns.length} layers`}>
            <defs>
              <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M1 1 L9 5 L1 9" fill="none" stroke="#161616" strokeWidth="1.6" strokeLinecap="round" />
              </marker>
            </defs>
            {map.columns.map((c, i) => (
              <g key={c.id}>
                <rect x={c.x - 14} y={8} width={c.w + 28} height={map.height - 16} rx={18} fill={COL_TINT[c.id] ?? ["#fffbeb", "#faf5ff", "#f0fdf4", "#fff7ed", "#eff6ff"][i % 5]} stroke="#e5e2da" strokeDasharray="4 6" />
                <text x={c.x + c.w / 2} y={40} textAnchor="middle" className={map.mode === "directory" && !["tests", "infra", "(other)"].includes(c.id) ? "mapcol mono" : "mapcol"}>{c.name}</text>
                {i > 0 && <text x={c.x - 35} y={40} textAnchor="middle" className="mapcol" style={{ fontSize: 22 }} aria-hidden>→</text>}
              </g>
            ))}
            {map.edges.map((e) => {
              const a = byId.get(e.from)!, b = byId.get(e.to)!;
              if (hiddenInMode(a) || hiddenInMode(b)) return null;
              const sameCol = a.x === b.x;
              const x1 = sameCol ? a.x + a.w : a.x < b.x ? a.x + a.w : a.x;
              const x2 = sameCol ? b.x + b.w : a.x < b.x ? b.x : b.x + b.w;
              const y1 = a.y + a.h / 2, y2 = b.y + b.h / 2;
              const bend = sameCol ? 46 : Math.max(30, Math.abs(x2 - x1) / 2);
              const c1 = sameCol ? x1 + bend : x1 + (x2 > x1 ? bend : -bend);
              const c2 = sameCol ? x2 + bend : x2 + (x2 > x1 ? -bend : bend);
              const d = `M${x1},${y1} C${c1},${y1} ${c2},${y2} ${x2},${y2}`;
              const dim = neighbours ? !(neighbours.has(e.from) && neighbours.has(e.to) && (e.from === focus || e.to === focus)) : group !== null ? !(a.groupNumber === group || b.groupNumber === group) : false;
              return (
                <g key={`${e.from}>${e.to}`} className={`mapedge ${dim ? "dim" : ""}`}>
                  <RoughPath d={d} seed={hashSeed(e.from + e.to)} dashed={e.source !== "verified"} strokeWidth={focus && !dim ? 2.2 : 1.4} />
                  <path d={d} fill="none" stroke="none" markerEnd="url(#arr)" />
                </g>
              );
            })}
            {map.nodes.map((n) => {
              if (hiddenInMode(n)) return null;
              const gone = goneInMode(n);
              const f = n.file;
              const fill = !n.changed ? "#ffffff" : FILL[f?.status ?? "modified"] ?? "#fef3c7";
              const label = n.label.length > 23 ? "…" + n.label.slice(-21) : n.label;
              return (
                <g
                  key={n.id}
                  className={`mapnode ${dimNode(n) ? "dim" : ""} ${gone ? "gone" : ""}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.id}${n.changed ? `, ${f?.status}` : ", unchanged neighbour"}`}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(n.id)}
                  onBlur={() => setHover(null)}
                  onClick={(ev) => { ev.stopPropagation(); setSel(n.id); }}
                  onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setSel(n.id); } }}
                >
                  <RoughBox x={n.x} y={n.y} w={n.w} h={n.h} fill={gone ? "#f3f4f6" : fill} seed={hashSeed(n.id)} dashed={!n.changed || gone} strokeWidth={sel === n.id ? 2.6 : 1.5} />
                  {n.groupNumber && (
                    <>
                      <circle cx={n.x + 2} cy={n.y + 2} r={11} fill="#fff" stroke="#161616" strokeWidth={1.4} />
                      <text x={n.x + 2} y={n.y + 8} textAnchor="middle" className="mapnum">{n.groupNumber}</text>
                    </>
                  )}
                  {f?.bucket === "core" && <rect x={n.x + n.w - 18} y={n.y + 8} width={10} height={10} rx={3} fill="#fdba8c" stroke="#161616" strokeWidth={1} />}
                  <text x={n.x + 14} y={n.y + 27} className="nodelabel" style={gone ? { textDecoration: "line-through" } : undefined}>{label}</text>
                  <text x={n.x + 14} y={n.y + 47} className="nodesub">
                    {!n.changed ? "unchanged · imported" : gone ? "removed in this PR" : f ? `${f.status === "added" ? "new · " : f.status === "removed" ? "removed · " : ""}+${f.additions} −${f.deletions}` : ""}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="maplegend">
            <span><Swatch c="#d1fae5" /> New</span>
            <span><Swatch c="#fef3c7" /> Changed</span>
            <span><Swatch c="#ffe4d6" /> Removed</span>
            <span><Swatch c="#fff" dashed /> Unchanged neighbour</span>
            <span><Swatch c="#fdba8c" small /> Core</span>
            <span>A ⟶ B: A imports B (solid = resolved, dashed = path alias guess)</span>
            <span className="spacer" />
            <span><Prov p="heuristic" compact /> {map.mode === "layer" ? "columns are layers inferred from paths" : "one layer dominates, so columns are package folders"}</span>
            {map.hiddenNeighbours > 0 && <span className="muted">+{map.hiddenNeighbours} more neighbours hidden</span>}
          </div>
        </div>
        {mode === "before" && <p className="muted" style={{ fontSize: 13.5 }}>Before view hides the files this PR adds. Import arrows come from the head version of each file.</p>}
      </div>
      <aside className="side" aria-live="polite">
        {selected ? <NodeDetail n={selected} ctx={ctx} /> : <MapHelp ctx={ctx} />}
      </aside>
    </div>
  );
}

function Swatch({ c, dashed, small }: { c: string; dashed?: boolean; small?: boolean }) {
  return <span style={{ display: "inline-block", width: small ? 10 : 16, height: small ? 10 : 12, background: c, border: `1.3px ${dashed ? "dashed" : "solid"} #161616`, borderRadius: 3, verticalAlign: "-1px" }} />;
}

function MapHelp({ ctx }: { ctx: Ctx }) {
  return (
    <>
      <h3>How to read the map</h3>
      <p style={{ fontSize: 14.5, marginTop: 0 }}>Each box is a file. {ctx.w.files.length ? "Columns follow a request from what the user sees (left) to data (right) — or, when a PR lives in one layer, one column per package folder." : ""} Arrows are real import statements we parsed.</p>
      <h5>Try</h5>
      <ul>
        <li>• Hover a file to light up what it touches.</li>
        <li>• Click a file for its story and connections.</li>
        <li>• Toggle Before / After to see what appears or disappears.</li>
        <li>• Pick a group to see one slice of the change.</li>
      </ul>
      <h5>Layers</h5>
      <ul>
        {LAYERS.map((l) => <li key={l.id}><b>{l.name}</b> <span className="muted">— {l.hint}</span></li>)}
      </ul>
      <div style={{ marginTop: 16 }}><button className="btn sm" onClick={() => ctx.setTab("files")}>Browse all files →</button></div>
    </>
  );
}

function NodeDetail({ n, ctx }: { n: MapNode; ctx: Ctx }) {
  const f = n.file;
  const card = f ? ctx.w.narrative?.files[f.filename] : undefined;
  const layer = LAYERS.find((l) => l.id === n.layer)!;
  const tests = ctx.w.tests.matches.find((m) => m.source === n.id)?.tests ?? [];
  return (
    <>
      <div className="kicker">{layer.name} <Prov p="heuristic" compact /></div>
      <h3>{n.label}</h3>
      <div className="mono muted" style={{ fontSize: 12, wordBreak: "break-all" }}>{n.id}</div>
      {f ? (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0" }}>
            <BucketChip b={f.bucket} /><StatusChip f={f} /><Delta a={f.additions} d={f.deletions} />
          </div>
          <p style={{ fontSize: 13.5, margin: 0 }} className="muted">{f.bucketReason}</p>
          {card && (
            <>
              <h5>Why it changes</h5>
              <div style={{ fontSize: 14.5 }}><ClaimText c={card.why} onJump={ctx.jump} /></div>
            </>
          )}
          {f.symbols.length > 0 && (
            <>
              <h5>Functions & types</h5>
              <ul>{f.symbols.map((s) => <li key={s.name}><button className="evref" onClick={() => ctx.openFile(f.filename, s.line)}>{s.name}</button><span className="muted">{s.source === "verified" ? "added" : "near"} line {s.line}</span>{s.source !== "verified" && <Prov p="heuristic" compact />}</li>)}</ul>
            </>
          )}
          <button className="btn sm yellow" style={{ marginTop: 14 }} onClick={() => ctx.openFile(f.filename)}>Open file & diff →</button>
        </>
      ) : (
        <p style={{ fontSize: 14 }}>Not changed in this PR. It's on the map because a changed file imports it, or it imports one.</p>
      )}
      <Edges title="Imports" items={ctx.w.files.find((x) => x.filename === n.id)?.imports.filter((e) => e.resolved).map((e) => ({ path: e.to, line: e.line, src: e.source })) ?? []} ctx={ctx} from={n.id} />
      <Edges title="Imported by" items={(f?.importedBy ?? []).map((e) => ({ path: e.from, line: e.line, src: e.source }))} ctx={ctx} />
      {tests.length > 0 && (
        <>
          <h5>Related tests</h5>
          <ul>{tests.map((t) => <li key={t.path}><span className="mono" style={{ fontSize: 12.5, wordBreak: "break-all" }}>{t.path}</span><Prov p={t.source} compact /><span className="muted">{t.how}{t.inPR ? " · in PR" : ""}</span></li>)}</ul>
        </>
      )}
      {!f && (
        <a className="btn sm" style={{ marginTop: 14 }} href={`https://github.com/${ctx.w.pr.headRepo}/blob/${ctx.w.pr.headSha}/${n.id}`} target="_blank" rel="noreferrer">View on GitHub ↗</a>
      )}
    </>
  );
}

function Edges({ title, items, ctx, from }: { title: string; items: { path: string; line: number; src: "verified" | "heuristic" | "author" | "ai" | "not-run" }[]; ctx: Ctx; from?: string }) {
  if (!items.length) return null;
  return (
    <>
      <h5>{title} ({items.length})</h5>
      <ul>
        {items.slice(0, 14).map((e) => (
          <li key={e.path}>
            <button className="evref" onClick={() => (from ? ctx.jump(`${from}:${e.line}`) || ctx.jump(e.path) : ctx.jump(`${e.path}:${e.line}`) || ctx.jump(e.path))} style={{ wordBreak: "break-all", textAlign: "left" }}>
              {e.path.split("/").slice(-2).join("/")}
            </button>
            <span className="muted mono" style={{ fontSize: 11.5 }}>line {e.line}</span>
            {e.src !== "verified" && <Prov p={e.src} compact />}
          </li>
        ))}
        {items.length > 14 && <li className="muted">+{items.length - 14} more</li>}
      </ul>
    </>
  );
}
