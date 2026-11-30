import { useState } from "react";
import type { Gate } from "../core/types";
import { baseName, ClaimText, PROV, Prov } from "./common";
import type { Ctx } from "./PRView";

const ICON: Record<Gate["status"], string> = { clear: "✓", check: "!", blocker: "✕", "not-run": "○" };
const WORD: Record<Gate["status"], string> = { clear: "Nothing flagged", check: "Check", blocker: "Blocker", "not-run": "Not run" };

export function Evidence({ ctx }: { ctx: Ctx }) {
  const { w } = ctx;
  const t = w.tests;
  const order: Record<Gate["status"], number> = { blocker: 0, check: 1, "not-run": 2, clear: 3 };
  const gates = [...w.gates].sort((a, b) => order[a.status] - order[b.status]);
  return (
    <div className="ev-grid">
      <section>
        <div className="kicker">Impact & safety</div>
        <h2 className="hand ba-title">Safety gates</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 14.5 }}>
          Deterministic checks on the lines this PR <b>adds</b> — findings on untouched code never appear here. A gate with no findings means the patterns didn't match, not that the code is safe. It explains; your reviewer decides.
        </p>
        <div className="gates">{gates.map((g) => <GateCard key={g.id} g={g} ctx={ctx} />)}</div>
      </section>
      <section>
        <div className="panel">
          <h3>Tests & CI</h3>
          <ul style={{ listStyle: "none", padding: 0 }}>
            <li><b>CI on head:</b> <CiBadge s={t.ci.status} /> {t.ci.summary}</li>
            {t.ci.runs.length > 0 && (
              <li>
                <details>
                  <summary className="muted" style={{ cursor: "pointer" }}>{t.ci.runs.length} check runs</summary>
                  <ul>{t.ci.runs.map((r, i) => <li key={i}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.name}</a> : r.name} — <span className="mono">{r.conclusion ?? "pending"}</span></li>)}</ul>
                </details>
              </li>
            )}
            <li style={{ marginTop: 8 }}><b>Test files in this PR:</b> {t.testFilesInPR.length ? t.testFilesInPR.map((p) => <button key={p} className="evref" onClick={() => ctx.jump(p)}>{baseName(p)}</button>) : <span className="muted">none</span>}</li>
            <li style={{ marginTop: 8 }}><b>Coverage:</b> <ClaimText c={t.coverage} /></li>
          </ul>
          {t.matches.length > 0 && (
            <>
              <h4 className="subh">Changed code with a related test</h4>
              <ul>
                {t.matches.map((m) => (
                  <li key={m.source}>
                    <button className="evref" onClick={() => ctx.jump(m.source)}>{baseName(m.source)}</button> ← {m.tests.map((x) => <span key={x.path} className="mono" style={{ fontSize: 12 }}>{baseName(x.path)} <span className="muted">({x.how}{x.inPR ? ", in PR" : ""})</span> </span>)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {t.gaps.length > 0 && (
            <>
              <h4 className="subh">No related test found <Prov p="heuristic" compact /></h4>
              <ul>{t.gaps.map((p) => <li key={p}><button className="evref" onClick={() => ctx.jump(p)}>{p}</button></li>)}</ul>
            </>
          )}
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Tests are matched by naming and by parsed imports — test presence, never a coverage percentage.</p>
        </div>

        <div className="panel" style={{ background: "#faf5ff" }}>
          <h3>What this walkthrough couldn't check</h3>
          <ul>{w.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>
          <p style={{ fontSize: 14, marginBottom: 0 }}>For AST call graphs, Semgrep and gitleaks, run the <a href="https://github.com/HarshitSharma007/pr-visualizer-skill" target="_blank" rel="noreferrer">skill</a> in your coding agent and import its <code>handoff.json</code>.</p>
        </div>

        <div className="panel">
          <h3>Reading the badges</h3>
          <div className="legend-grid">
            {(Object.keys(PROV) as (keyof typeof PROV)[]).map((p) => <div key={p}><Prov p={p} /> <span>{PROV[p].tip}</span></div>)}
          </div>
        </div>
      </section>
    </div>
  );
}

function CiBadge({ s }: { s: string }) {
  const bg = s === "success" ? "var(--mint)" : s === "failure" ? "#fca5a5" : s === "pending" ? "var(--yellow)" : "var(--grey)";
  return <span className="chip" style={{ background: bg }}>{s === "not-run" ? "not fetched" : s}</span>;
}

function GateCard({ g, ctx }: { g: Gate; ctx: Ctx }) {
  const [open, setOpen] = useState(g.status === "blocker" || (g.status === "check" && g.findings.length <= 6));
  return (
    <div className={`gate ${g.status}`}>
      <div className="top">
        <span className="ico" aria-hidden>{ICON[g.status]}</span>
        <h4>{g.name}</h4>
        <span className="st">{WORD[g.status]}{g.findings.length ? ` · ${g.findings.length}` : ""}</span>
        {g.findings.length > 0 && <button className="btn sm ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : "Show"}</button>}
      </div>
      <div className="tool">{g.tool} — {g.rule}</div>
      {open && g.findings.length > 0 && (
        <ul>
          {g.findings.slice(0, 40).map((f, i) => (
            <li key={i}>{f.text} <button className="evref" onClick={() => ctx.jump(f.evidence)}>{f.evidence}</button></li>
          ))}
          {g.findings.length > 40 && <li className="muted">+{g.findings.length - 40} more</li>}
        </ul>
      )}
      {g.note && <div className="tool" style={{ marginTop: 6 }}>{g.note}</div>}
    </div>
  );
}
