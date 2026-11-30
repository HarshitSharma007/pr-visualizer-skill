import { useMemo, useState } from "react";
import { bodyImages, type BodyImage } from "../core/story";
import type { AnalyzedFile } from "../core/types";
import { DEMOS } from "../examples/demos";
import { baseName, BucketChip, Delta, Prov } from "./common";
import { DiffView } from "./Diff";
import type { Ctx } from "./PRView";

export function BeforeAfter({ ctx }: { ctx: Ctx }) {
  const { w } = ctx;
  const demo = DEMOS[`${w.pr.owner}/${w.pr.repo}#${w.pr.number}`];
  const images = useMemo(() => bodyImages(w.pr.body), [w.pr.body]);
  const [state, setState] = useState<"before" | "after">("after");
  const real = w.files.filter((f) => f.bucket !== "mechanical");
  const [pick, setPick] = useState(() => (real.find((f) => f.bucket === "core") ?? real[0] ?? w.files[0])?.filename);
  const picked = w.files.find((f) => f.filename === pick);

  return (
    <div style={{ margin: "22px 0 60px" }}>
      <section className="ba-section">
        <div className="ba-head">
          <div>
            <div className="kicker">The app</div>
            <h2 className="hand ba-title">What users see, before &amp; after</h2>
          </div>
          {demo && (
            <div className="seg big" role="group" aria-label="Before or after">
              <button aria-pressed={state === "before"} onClick={() => setState("before")}>Before</button>
              <button aria-pressed={state === "after"} onClick={() => setState("after")}>After</button>
            </div>
          )}
        </div>

        {demo ? (
          <div className="ba-demo">
            <div className="ba-stage"><demo.Component state={state} key={state} /></div>
            <div>
              <div className="banner" style={{ background: "var(--yellow)", marginTop: 0 }}>{demo.label}</div>
              {w.narrative?.facts?.length ? (
                <ul className="factlist">
                  {w.narrative.facts.map((f, i) => <li key={i}><span aria-hidden>•</span><span>{f.text} <Prov p={f.source} compact /></span></li>)}
                </ul>
              ) : null}
            </div>
          </div>
        ) : images.length ? (
          <Screenshots images={images} />
        ) : (
          <div className="empty-narr">
            <span>
              <b>No app demo available — diagram only.</b> The PR description has no screenshots, and a demo can't be captured without running the app. For UI PRs, the skill can take real Playwright screenshots of base and head; here, compare the structure below or the map's Before/After toggle.
            </span>
            <button className="btn sm" onClick={() => ctx.setTab("map")}>Map before / after →</button>
          </div>
        )}
      </section>

      <section className="ba-section">
        <div className="kicker">The codebase</div>
        <h2 className="hand ba-title">What exists before vs. after <Prov p="verified" compact /></h2>
        <div className="ba-cols">
          <Col title="New" tint="#ecfdf3" files={w.files.filter((f) => f.status === "added" || f.status === "copied")} ctx={ctx} empty="No new files." />
          <Col title="Changed" tint="#fffbeb" files={w.files.filter((f) => f.status === "modified" || f.status === "changed" || f.status === "renamed")} ctx={ctx} empty="No files modified." />
          <Col title="Removed" tint="#fef2f2" files={w.files.filter((f) => f.status === "removed")} ctx={ctx} empty="Nothing removed." />
        </div>
        {(() => {
          const brk = w.gates.find((g) => g.id === "breaking");
          return brk?.findings.length ? (
            <div className="panel" style={{ background: "#fffbeb", marginTop: 14 }}>
              <h3>Public surface that changed</h3>
              <ul>{brk.findings.map((x, i) => <li key={i}>{x.text} <button className="evref" onClick={() => ctx.jump(x.evidence)}>{x.evidence}</button></li>)}</ul>
            </div>
          ) : null;
        })()}
      </section>

      {picked && (
        <section className="ba-section">
          <div className="ba-head">
            <div>
              <div className="kicker">The code</div>
              <h2 className="hand ba-title">Side by side</h2>
            </div>
            <select className="ba-pick" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Choose a file">
              {w.files.map((f) => <option key={f.filename} value={f.filename}>{f.bucket === "mechanical" ? "· " : ""}{f.filename} (+{f.additions} −{f.deletions})</option>)}
            </select>
          </div>
          <div className="diffwrap" style={{ marginTop: 10 }}>
            <div className="diffbar">
              <span className="mono" style={{ fontSize: 13 }}><span className="del">Before</span> · base {w.pr.baseSha.slice(0, 7)}</span>
              <span className="spacer" />
              <span className="mono" style={{ fontSize: 13 }}><span className="add">After</span> · head {w.pr.headSha.slice(0, 7)}</span>
            </div>
            <DiffView file={picked} pr={w.pr} mode="split" />
          </div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => ctx.openFile(picked.filename)}>Open {baseName(picked.filename)} with its explanation →</button>
        </section>
      )}
    </div>
  );
}

function Col({ title, tint, files, ctx, empty }: { title: string; tint: string; files: AnalyzedFile[]; ctx: Ctx; empty: string }) {
  return (
    <div className="ba-col" style={{ background: tint }}>
      <h4>{title} <span className="mono muted" style={{ fontSize: 13 }}>{files.length}</span></h4>
      {files.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>{empty}</p>
      ) : (
        <ul>
          {files.slice(0, 12).map((f) => (
            <li key={f.filename}>
              <button className="linkish mono" style={{ fontSize: 12.5, textAlign: "left", wordBreak: "break-all" }} onClick={() => ctx.openFile(f.filename)}>{f.filename}</button>
              <span style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}><BucketChip b={f.bucket} /><Delta a={f.additions} d={f.deletions} /></span>
            </li>
          ))}
          {files.length > 12 && <li className="muted">+{files.length - 12} more</li>}
        </ul>
      )}
    </div>
  );
}

function Screenshots({ images }: { images: BodyImage[] }) {
  const before = images.filter((i) => /before|old|current/i.test(i.label ?? ""));
  const after = images.filter((i) => /after|new|proposed/i.test(i.label ?? ""));
  const paired = before.length && after.length;
  return (
    <div>
      <div className="banner" style={{ background: "var(--yellow)", marginTop: 0 }}>
        <b>Screenshots from the PR description</b> — attached by the author, not captured here. <Prov p="author" compact />
      </div>
      {paired ? (
        <div className="ba-shots two">
          <figure><figcaption className="hand">Before</figcaption>{before.map((i) => <Shot key={i.url} i={i} />)}</figure>
          <figure><figcaption className="hand">After</figcaption>{after.map((i) => <Shot key={i.url} i={i} />)}</figure>
        </div>
      ) : (
        <div className="ba-shots">{images.map((i) => <figure key={i.url}>{i.label && <figcaption className="hand">{i.label}</figcaption>}<Shot i={i} /></figure>)}</div>
      )}
    </div>
  );
}

function Shot({ i }: { i: BodyImage }) {
  return (
    <a href={i.url} target="_blank" rel="noreferrer" className="shot">
      <img src={i.url} alt={i.alt || "Screenshot from the PR description"} loading="lazy" referrerPolicy="no-referrer" />
    </a>
  );
}
