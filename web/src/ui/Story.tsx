import { useEffect, useMemo, useRef, useState } from "react";
import { LAYERS, layerOf } from "../core/layers";
import type { AnalyzedFile } from "../core/types";
import { baseName, BucketChip, ClaimText, Delta, Prov, SketchArrow, StatusChip } from "./common";
import type { Ctx } from "./PRView";

export function Story({ ctx }: { ctx: Ctx }) {
  const { w } = ctx;
  return (
    <>
      <Overview ctx={ctx} />
      <div className="intent">
        <span className="hand">In one line:</span>
        <div><ClaimText c={ctx.intent} onJump={ctx.jump} /></div>
      </div>
      <LayerFlow ctx={ctx} />
      <Replay ctx={ctx} />
      {w.files.length === 0 && <p className="muted">This PR has no file changes.</p>}
    </>
  );
}

function Overview({ ctx }: { ctx: Ctx }) {
  const { w } = ctx;
  const s = w.size;
  const total = Math.max(1, s.coreCount + s.supportingCount + s.mechanicalCount);
  const blockers = w.gates.filter((g) => g.status === "blocker").length;
  const checks = w.gates.filter((g) => g.status === "check").length;
  const ci = w.tests.ci;
  return (
    <div className="overview">
      <div className="stat" style={{ background: "#eff6ff" }}>
        <div className="k">Files changed</div>
        <div className="v">{w.pr.changedFiles}</div>
        <div className="triage-bar" aria-hidden>
          <span style={{ width: `${(s.coreCount / total) * 100}%`, background: "var(--peach-2)" }} />
          <span style={{ width: `${(s.supportingCount / total) * 100}%`, background: "var(--blue-2)" }} />
          <span style={{ width: `${(s.mechanicalCount / total) * 100}%`, background: "#d1d5db" }} />
        </div>
        <div className="s">{s.coreCount} core · {s.supportingCount} supporting · {s.mechanicalCount} mechanical</div>
      </div>
      <div className="stat" style={{ background: "#f0fdf4" }}>
        <div className="k">Lines changed</div>
        <div className="v">{s.lines.toLocaleString()}</div>
        <div className="s"><Delta a={w.pr.additions} d={w.pr.deletions} /> {s.overThreshold ? "· over 400-line threshold" : "· reviewable in one sitting"}</div>
      </div>
      <button className="stat statbtn" style={{ background: blockers ? "#fff1f1" : "#fffbeb" }} onClick={() => ctx.setTab("evidence")}>
        <div className="k">Safety scan</div>
        <div className="v">{blockers ? `${blockers} blocker${blockers > 1 ? "s" : ""}` : checks ? `${checks} to check` : "Nothing flagged"}</div>
        <div className="s">Built-in patterns on added lines · see Evidence →</div>
      </button>
      <button className="stat statbtn" style={{ background: "#faf5ff" }} onClick={() => ctx.setTab("evidence")}>
        <div className="k">Tests & CI</div>
        <div className="v">{w.tests.testFilesInPR.length} test file{w.tests.testFilesInPR.length === 1 ? "" : "s"}</div>
        <div className="s">{ci.status === "not-run" ? "CI not fetched" : ci.summary}</div>
      </button>
    </div>
  );
}

/** "User interface → Logic → Data → Tests" — which layers this PR touches, in request order. */
function LayerFlow({ ctx }: { ctx: Ctx }) {
  const counts = useMemo(() => {
    const m = new Map<string, AnalyzedFile[]>();
    for (const f of ctx.w.files) {
      if (f.bucket === "mechanical") continue;
      const l = layerOf(f.filename, f.isTest);
      m.set(l, [...(m.get(l) ?? []), f]);
    }
    return LAYERS.filter((l) => m.has(l.id)).map((l) => ({ ...l, files: m.get(l.id)! }));
  }, [ctx.w]);
  if (!counts.length) return null;
  const tints = ["var(--yellow)", "var(--lavender)", "var(--mint)", "var(--peach)", "var(--blue)", "#fff", "var(--grey)"];
  return (
    <div className="flowwrap">
      <div className="kicker" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        Where this PR lands <Prov p="heuristic" compact /> <span style={{ textTransform: "none", letterSpacing: 0 }}>layers inferred from file paths</span>
      </div>
      <div className="flowstrip">
        {counts.map((l, i) => (
          <span key={l.id} style={{ display: "contents" }}>
            {i > 0 && <SketchArrow seed={i + 3} />}
            <button className="flownode" style={{ background: tints[LAYERS.findIndex((x) => x.id === l.id)] }} onClick={() => ctx.setTab("map")} title={l.files.map((f) => f.filename).join("\n")}>
              <span className="num">{l.files.length}</span> {l.name}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function chapterMs(text: string) {
  return Math.min(14000, 5000 + text.length * 35);
}

function Replay({ ctx }: { ctx: Ctx }) {
  const { story, w } = ctx;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const total = story.length;
  const step = story[Math.min(i, total - 1)];
  const dur = chapterMs(step?.text.text ?? "");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setElapsed(0), [i]);
  useEffect(() => {
    if (!playing) return;
    const started = Date.now() - elapsed;
    const t = setInterval(() => {
      const e = Date.now() - started;
      if (e >= dur) {
        if (i < total - 1) setI(i + 1);
        else setPlaying(false);
      } else setElapsed(e);
    }, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, i, dur, total]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,button")) return;
      if (e.key === "ArrowRight") setI((x) => Math.min(total - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
      else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [total]);

  if (!step) return null;
  const byPath = new Map(w.files.map((f) => [f.filename, f]));
  const overall = ((i + (playing ? elapsed / dur : 0)) / total) * 100;
  const isLast = i === total - 1;

  return (
    <section className="story" aria-label="PR Replay">
      <div>
        <div className="kicker" style={{ margin: "4px 12px 8px" }}>PR Replay</div>
        <nav className="chapters">
          {story.map((s, k) => (
            <button key={k} className={`chapter-btn ${k < i ? "done" : ""}`} aria-current={k === i} onClick={() => { setI(k); setPlaying(false); }}>
              <span className="n">{k + 1}</span>
              <span>{s.title}</span>
            </button>
          ))}
        </nav>
      </div>
      <div ref={ref}>
        <div className="replay">
          <button className="btn sm yellow" onClick={() => { if (isLast && !playing) setI(0); setPlaying((p) => !p); }} aria-label={playing ? "Pause replay" : "Play replay"}>
            {playing ? "❚❚ Pause" : isLast ? "↺ Replay" : "▶ Play"}
          </button>
          <div className="progress" role="progressbar" aria-valuenow={Math.round(overall)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${overall}%` }} /></div>
          <span className="mono muted" style={{ fontSize: 12 }}>{i + 1}/{total}</span>
        </div>
        <article className="chapter" key={i}>
          <div className="kicker">Chapter {i + 1} of {total}</div>
          <h2>{step.title}</h2>
          <div className="body"><ClaimText c={step.text} onJump={ctx.jump} block /></div>
          {isLast && w.narrative?.facts?.length ? (
            <ul className="factlist">
              {w.narrative.facts.map((f, k) => (
                <li key={k}><span aria-hidden>•</span><span>{f.text} <Prov p={f.source} compact /></span></li>
              ))}
            </ul>
          ) : null}
          {step.files.length > 0 && (
            <div className="files">
              {step.files.slice(0, 9).map((p, k) => {
                const f = byPath.get(p);
                return (
                  <button key={p} className="fcard" style={{ animationDelay: `${k * 60}ms` }} onClick={() => (f ? ctx.openFile(p) : undefined)} disabled={!f} title={f ? "Open file" : "Not changed in this PR"}>
                    <span className="name">{baseName(p)}</span>
                    <span className="path">{p}</span>
                    {f ? (
                      <>
                        <span className="row"><BucketChip b={f.bucket} /><StatusChip f={f} /><Delta a={f.additions} d={f.deletions} /></span>
                        {w.narrative?.files[p] && <span className="muted" style={{ fontSize: 13.5 }}>{w.narrative.files[p].why.text.slice(0, 120)}{w.narrative.files[p].why.text.length > 120 ? "…" : ""}</span>}
                      </>
                    ) : (
                      <span className="row muted">Existing test — not changed in this PR</span>
                    )}
                  </button>
                );
              })}
              {step.files.length > 9 && <div className="fcard" style={{ justifyContent: "center", alignItems: "center" }}>+{step.files.length - 9} more in Files</div>}
            </div>
          )}
          {ctx.storyIsFallback && i === 0 && (
            <div className="empty-narr" style={{ marginTop: 22 }}>
              <span>This replay was built from the code and the author's description alone — no AI. Want plain-language chapters and a why for every file?</span>
              <button className="btn sm lav" onClick={ctx.onExplain} disabled={ctx.narrating}>{ctx.narrating ? "Explaining…" : ctx.hasAiKey ? "✦ Explain with AI" : "✦ Add a key to explain"}</button>
            </div>
          )}
          <div className="chapter-nav">
            <button className="btn sm" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>← Previous</button>
            {isLast ? (
              <button className="btn sm mint" onClick={() => ctx.setTab("map")}>Explore the map →</button>
            ) : (
              <button className="btn sm" onClick={() => setI(i + 1)}>Next: {story[i + 1].title} →</button>
            )}
          </div>
        </article>
        <p className="muted" style={{ fontSize: 13 }}>Tip: ← → move between chapters, space plays, 1–5 switch views.</p>
      </div>
    </section>
  );
}
