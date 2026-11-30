import { useMemo, useState } from "react";
import { layerOf, LAYERS } from "../core/layers";
import type { AnalyzedFile, Claim } from "../core/types";
import { baseName, BucketChip, ClaimText, Delta, Prov, SketchArrow, StatusChip } from "./common";
import { DiffView, type DiffMode } from "./Diff";
import type { Ctx } from "./PRView";

export function Files({ ctx, path }: { ctx: Ctx; path?: string }) {
  const { w } = ctx;
  const [q, setQ] = useState("");
  const ordered = w.files;
  const current = ordered.find((f) => f.filename === path) ?? ordered.find((f) => f.bucket !== "mechanical") ?? ordered[0];
  const match = (f: AnalyzedFile) => !q || f.filename.toLowerCase().includes(q.toLowerCase());
  const mech = ordered.filter((f) => f.bucket === "mechanical" && match(f));

  if (!current) return <p className="muted" style={{ margin: 24 }}>No files changed.</p>;
  return (
    <div className="files-layout">
      <nav className="tree" aria-label="Changed files">
        <input className="treesearch" placeholder={`Filter ${ordered.length} files…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter files" />
        {w.groups.map((g) => {
          const fs = g.files.map((p) => ordered.find((f) => f.filename === p)!).filter((f) => f && match(f));
          if (!fs.length) return null;
          const gn = ctx.groupName(g);
          return (
            <div key={g.id}>
              <h4>{g.number}. {gn.name}</h4>
              {fs.map((f) => <TreeItem key={f.filename} f={f} on={f === current} ctx={ctx} />)}
            </div>
          );
        })}
        {mech.length > 0 && (
          <div>
            <h4 style={{ color: "var(--muted)" }}>Mechanical — skim</h4>
            {mech.map((f) => <TreeItem key={f.filename} f={f} on={f === current} ctx={ctx} />)}
          </div>
        )}
      </nav>
      <FileDetail key={current.filename} f={current} ctx={ctx} />
    </div>
  );
}

function TreeItem({ f, on, ctx }: { f: AnalyzedFile; on: boolean; ctx: Ctx }) {
  return (
    <button className="tree-item" aria-current={on} onClick={() => ctx.openFile(f.filename)} title={`${f.filename}\n${f.bucketReason}`}>
      <span className={`dot ${f.bucket}`} aria-hidden />
      <span className="nm">{baseName(f.filename)}</span>
      {f.status === "added" && <span className="tiny add">new</span>}
      {f.status === "removed" && <span className="tiny del">del</span>}
      <span className="tiny"><span className="add">+{f.additions}</span> <span className="del">−{f.deletions}</span></span>
    </button>
  );
}

function FileDetail({ f, ctx }: { f: AnalyzedFile; ctx: Ctx }) {
  const { w } = ctx;
  const [mode, setMode] = useState<DiffMode>("unified");
  const idx = w.files.indexOf(f);
  const group = w.groups.find((g) => g.id === f.groupId);
  const card = w.narrative?.files[f.filename];
  const tests = w.tests.matches.find((m) => m.source === f.filename)?.tests ?? [];
  const gateHits = useMemo(() => w.gates.flatMap((g) => g.findings.filter((x) => x.evidence.startsWith(f.filename)).map((x) => ({ gate: g, x }))), [w, f]);
  const focus = ctx.focusLine?.path === f.filename ? ctx.focusLine : null;
  const prev = w.files[idx - 1], next = w.files[idx + 1];
  const layer = LAYERS.find((l) => l.id === layerOf(f.filename, f.isTest))!;

  return (
    <article>
      <div className="filehead">
        <div className="count">PR {w.pr.number} / {String(idx + 1).padStart(2, "0")} of {String(w.files.length).padStart(2, "0")}</div>
        <h2>{baseName(f.filename)}</h2>
        <div className="path">{f.filename}{f.previous_filename ? `  (was ${f.previous_filename})` : ""}</div>
        <div className="row">
          <BucketChip b={f.bucket} />
          <StatusChip f={f} />
          <Delta a={f.additions} d={f.deletions} />
          <span className="chip">{f.language}</span>
          <span className="chip" title="Layer inferred from the path">{layer.name}</span>
          {f.sensitive.map((s) => <span key={s} className="chip" style={{ background: "#fff1f1" }} title="Sensitive path keyword — core at any size">⚑ {s}</span>)}
        </div>
        <p className="muted" style={{ fontSize: 13.5, margin: "6px 0 0" }}>Triage: {f.bucketReason}</p>
      </div>

      {group && (
        <div className="groupname">
          <span>{group.number}. {ctx.groupName(group).name}</span>
          {ctx.groupName(group).ai && <Prov p="ai" compact />}
        </div>
      )}

      {card ? (
        <>
          <div className="box why">
            <div className="label">Why this file changes <Prov p={card.why.source} compact /></div>
            <div className="boxtext"><ClaimText c={card.why} onJump={ctx.jump} bare /></div>
          </div>
          <div className="flow3">
            <Box cls="io" label="Input" c={card.input} ctx={ctx} />
            <div className="arrow"><SketchArrow w={30} h={18} seed={idx + 2} /></div>
            <Box cls="this" label="This file" c={card.thisFile} ctx={ctx} />
            <div className="arrow"><SketchArrow w={30} h={18} seed={idx + 9} /></div>
            <Box cls="io" label="Result" c={card.result} ctx={ctx} />
          </div>
          <div className="box dist">
            <div className="label">Keep this distinction <Prov p={card.distinction.source} compact /></div>
            <div className="boxtext"><ClaimText c={card.distinction} onJump={ctx.jump} bare /></div>
          </div>
        </>
      ) : f.bucket === "mechanical" ? (
        <div className="empty-narr">This is a <b>{f.bucketReason.toLowerCase()}</b> — mechanical, so it isn't explained. Skim the diff to confirm it's only what it claims to be: a "rename" with a logic edit hiding inside is a classic trap.</div>
      ) : (
        <div className="empty-narr">
          <span>No explanation yet — below is everything the engine verified about this file. Want the why, the input and the result in plain words?</span>
          <button className="btn sm lav" onClick={ctx.onExplain} disabled={ctx.narrating}>{ctx.narrating ? "Explaining…" : "✦ Explain with AI"}</button>
        </div>
      )}

      <div className="facts">
        <div className="box">
          <div className="label">What changed <Prov p="verified" compact /></div>
          <ul>
            <li>{f.hunks.length} hunk{f.hunks.length === 1 ? "" : "s"}{f.changedSpan ? <> · head lines <button className="evref" onClick={() => ctx.openFile(f.filename, f.changedSpan![0])}>{f.changedSpan[0]}–{f.changedSpan[1]}</button></> : null}</li>
            {f.symbols.some((s) => s.source === "verified") && (
              <li>
                Adds: {f.symbols.filter((s) => s.source === "verified").map((s) => <button key={s.name} className="evref" onClick={() => ctx.openFile(f.filename, s.line)}>{s.name}</button>)}
                <span className="muted">— definitions on added lines</span>
              </li>
            )}
            {f.symbols.some((s) => s.source !== "verified") && (
              <li>
                Near: {f.symbols.filter((s) => s.source !== "verified").map((s) => <button key={s.name} className="evref" onClick={() => ctx.openFile(f.filename, s.line)}>{s.name}</button>)}
                <Prov p="heuristic" compact /> <span className="muted">from hunk headers — inferred, verify</span>
              </li>
            )}
            {gateHits.map(({ gate, x }, i) => (
              <li key={i}><b>{gate.status === "blocker" ? "🔴" : "⚠️"} {gate.name}:</b> {x.text} <button className="evref" onClick={() => ctx.jump(x.evidence)}>{x.evidence.replace(f.filename, "line")}</button></li>
            ))}
          </ul>
        </div>
        <div className="box">
          <div className="label">Connections <Prov p="verified" compact /></div>
          <ul>
            <li>Imports {f.imports.filter((e) => e.resolved).length} repo file{f.imports.filter((e) => e.resolved).length === 1 ? "" : "s"}{f.imports.some((e) => !e.resolved && !/^[@\w]/.test(e.specifier)) ? " (some unresolved)" : ""}</li>
            <li>
              Imported by: {f.importedBy.length ? f.importedBy.map((e) => <button key={e.from} className="evref" onClick={() => ctx.jump(e.from)}>{baseName(e.from)}:{e.line}</button>) : <span className="muted">none among the files we read</span>}
            </li>
            <li>
              Tests: {tests.length ? tests.map((t) => <span key={t.path}><span className="mono" style={{ fontSize: 12 }}>{baseName(t.path)}</span> <span className="muted">({t.how}{t.inPR ? ", in PR" : ""})</span> </span>) : <span className="muted">{f.isTest ? "this is a test file" : "no related test found"}</span>}
            </li>
          </ul>
        </div>
      </div>

      <div className="diffwrap">
        <div className="diffbar">
          <span className="hand">The code</span>
          <span className="spacer" />
          <div className="seg" role="group" aria-label="Diff view">
            <button aria-pressed={mode === "unified"} onClick={() => setMode("unified")}>Unified</button>
            <button aria-pressed={mode === "split"} onClick={() => setMode("split")}>Split</button>
            <button aria-pressed={mode === "full"} onClick={() => setMode("full")}>Full file</button>
          </div>
          <a className="btn sm ghost" href={`${w.pr.url}/files`} target="_blank" rel="noreferrer">GitHub ↗</a>
        </div>
        <DiffView file={f} pr={w.pr} mode={mode} focus={focus} />
      </div>

      <p className="mono muted" style={{ fontSize: 12, marginTop: 10 }}>
        Source: {w.pr.headSha.slice(0, 12)} | High-level explanation, not proof of backend deployment
      </p>
      <div className="chapter-nav" style={{ marginBottom: 60 }}>
        {prev ? <button className="btn sm" onClick={() => ctx.openFile(prev.filename)}>← {baseName(prev.filename)}</button> : <span />}
        {next ? <button className="btn sm" onClick={() => ctx.openFile(next.filename)}>{baseName(next.filename)} →</button> : <button className="btn sm mint" onClick={() => ctx.setTab("evidence")}>Check the evidence →</button>}
      </div>
    </article>
  );
}

function Box({ cls, label, c, ctx }: { cls: string; label: string; c: Claim; ctx: Ctx }) {
  return (
    <div className={`box ${cls}`}>
      <div className="label">{label} <Prov p={c.source} compact /></div>
      <div className="boxtext"><ClaimText c={c} onJump={ctx.jump} bare /></div>
    </div>
  );
}
