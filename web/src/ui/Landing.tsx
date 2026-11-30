import { useEffect, useRef, useState } from "react";
import { go } from "../App";
import { parsePrUrl } from "../core/github";
import { EXAMPLES, LIVE_EXAMPLES } from "../examples";
import { PROV, Prov, SketchArrow, Squiggle } from "./common";
import { RoughBox } from "./sketch";
import { GitHubStatus } from "./Settings";

export function Landing({ ghToken, onImport, onSettings }: { ghToken: string; onImport: (text: string) => void; onSettings: () => void }) {
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const ref = parsePrUrl(url);
    if (!ref) {
      setErr(url.trim() ? "That doesn't look like a pull request link. Try https://github.com/owner/repo/pull/123 or owner/repo#123." : "Paste a GitHub pull request link first.");
      return;
    }
    setErr("");
    go(`#/pr/${ref.owner}/${ref.repo}/${ref.number}`);
  };

  const readFile = async (f?: File | null) => f && onImport(await f.text());

  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        setDrag(true);
      }
    };
    const leave = (e: DragEvent) => !e.relatedTarget && setDrag(false);
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDrag(false);
      void readFile(e.dataTransfer?.files[0]);
    };
    addEventListener("dragover", over);
    addEventListener("dragleave", leave);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", over);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", drop);
    };
  });

  return (
    <main>
      {drag && <div className="dropzone"><div className="hand">Drop your walkthrough.json or handoff.json</div></div>}
      <div className="wrap">
        <section className="hero">
          <div>
            <div className="kicker">Open source · runs in your browser · no sign-up</div>
            <h1>
              Understand any PR.{" "}
              <span className="hl">
                Visually.
                <Squiggle />
              </span>
            </h1>
            <p className="sub">Turn complex code changes into stories your entire engineering team can follow.</p>
            <form className="urlbox" onSubmit={submit}>
              <label htmlFor="pr-url" className="sr">GitHub pull request URL</label>
              <input
                id="pr-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/owner/repo/pull/123"
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
              <button className="btn primary" type="submit">Visualize PR →</button>
            </form>
            {err && <div className="url-err" role="alert">{err}</div>}
            <div className="url-hint">
              <button className="linkish" onClick={onSettings}><GitHubStatus token={ghToken} /></button>
              <span aria-hidden>·</span>
              <button className="linkish" onClick={() => go("#/example/gitdiagram-205")}>Try an example</button>
              <span aria-hidden>·</span>
              <button className="linkish" onClick={() => fileRef.current?.click()}>Import JSON</button>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => readFile(e.target.files?.[0])} />
            </div>
          </div>
          <HeroPreview />
        </section>

        <section className="section" aria-labelledby="how">
          <div className="kicker">How it works</div>
          <h2 id="how">From a link to a story in seconds</h2>
          <p className="lede">No AI is needed for the facts: the engine reads the real diff, sorts every file and checks what it can. Add a key if you want plain-language explanations on top.</p>
          <div className="steps">
            <Step n={1} title="Paste a PR link" color="var(--yellow)">Any public GitHub pull request — or a private one with your token. Nothing is uploaded anywhere.</Step>
            <Step n={2} title="We read the real diff" color="var(--mint)">Every file is triaged <b>core / supporting / mechanical</b>, imports are parsed into a map, tests are matched, and safety patterns are scanned on added lines.</Step>
            <Step n={3} title="You get the story" color="var(--lavender)">Replay the PR chapter by chapter, explore the map, open any file with its diff beside the explanation. Share the link.</Step>
          </div>
        </section>

        <section className="section" aria-labelledby="views">
          <div className="kicker">Five ways to read one PR</div>
          <h2 id="views">Start with the story, end with the evidence</h2>
          <div className="views">
            <View color="var(--yellow)" icon="▶" title="Story & Replay">The PR as chapters: the problem, the core change, supporting work, tests, the result. Press play.</View>
            <View color="var(--lavender)" icon="◇" title="Story Map">Changed files laid out from UI to data, wired by the imports we parsed. Click a node to follow it.</View>
            <View color="var(--mint)" icon="≡" title="Files">Each file's why → input → result, with the real diff one click away and every line reference clickable.</View>
            <View color="var(--peach)" icon="⇄" title="Before / After">Author's screenshots, labelled mocks, and base-vs-head code side by side.</View>
            <View color="var(--blue)" icon="✓" title="Evidence">Safety gates, tests, CI and what couldn't be checked — never a pass that didn't run.</View>
          </div>
        </section>

        <section className="section" aria-labelledby="ex">
          <div className="kicker">Examples</div>
          <h2 id="ex">See it on real pull requests</h2>
          <p className="lede">These open instantly from a saved copy of each PR. The live ones are fetched from GitHub when you click.</p>
          <div className="examples">
            {EXAMPLES.map((e, i) => (
              <button key={e.id} className="ex-card" onClick={() => go(`#/example/${e.id}`)} style={{ ["--tint" as string]: ["var(--yellow)", "var(--lavender)", "var(--mint)"][i % 3] }}>
                <span className="mono muted" style={{ fontSize: 12.5 }}>{e.ref}</span>
                <h3>{e.title}</h3>
                <span className="muted" style={{ fontSize: 14.5 }}>{e.blurb}</span>
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto" }}>
                  {e.tags.map((t) => <span key={t} className="chip">{t}</span>)}
                </span>
              </button>
            ))}
            <div className="ex-card ghost">
              <span className="kicker">Live from GitHub</span>
              {LIVE_EXAMPLES.map((e) => (
                <button key={e.url} className="linkish" style={{ textAlign: "left" }} onClick={() => { const r = parsePrUrl(e.url)!; go(`#/pr/${r.owner}/${r.repo}/${r.number}`); }}>
                  <span className="mono" style={{ fontSize: 12.5 }}>{e.ref}</span> — {e.title} →
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="section" aria-labelledby="trust">
          <div className="kicker">Technically credible</div>
          <h2 id="trust">Facts, claims and guesses — always labelled</h2>
          <p className="lede">Every sentence carries a badge saying where it came from. Hover one to see what it means. A check that didn't run says so — it is never shown as a pass.</p>
          <div className="trust">
            {(Object.keys(PROV) as (keyof typeof PROV)[]).map((p) => (
              <div className="trust-item" key={p}>
                <Prov p={p} />
                <p>{PROV[p].tip}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" aria-labelledby="two">
          <div className="kicker">Two products, one engine</div>
          <h2 id="two">Use it in the browser — or inside your coding agent</h2>
          <div className="two">
            <div className="panel" style={{ background: "#fffbeb" }}>
              <h3>PR Visualizer Web</h3>
              <p>This site. Paste a link, get an interactive walkthrough. Facts computed in your browser; explanations optional with your own key. Export or share the result.</p>
            </div>
            <div className="arrowcell" aria-hidden><SketchArrow w={60} h={24} seed={11} /></div>
            <div className="panel" style={{ background: "#faf5ff" }}>
              <h3>PR Visualizer Skill</h3>
              <p>An agent skill for Claude Code and others. It goes deeper — AST call graphs, Semgrep, gitleaks — and writes a <code>handoff.json</code> you can drop here to see it all visually.</p>
              <a className="btn sm" href="https://github.com/HarshitSharma007/pr-visualizer-skill" target="_blank" rel="noreferrer">Get the skill ↗</a>
            </div>
          </div>
        </section>
      </div>
      <footer className="footer">
        <div className="wrap" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <span>PR Visualizer — understand code you didn't write. MIT licensed.</span>
          <span className="spacer" />
          <span>It explains; it doesn't approve or block. Your reviewer decides.</span>
        </div>
      </footer>
    </main>
  );
}

function Step({ n, title, color, children }: { n: number; title: string; color: string; children: React.ReactNode }) {
  return (
    <div className="step">
      <div className="n" style={{ background: color }}>{n}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

function View({ color, icon, title, children }: { color: string; icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="viewcard">
      <div className="vi" style={{ background: color }} aria-hidden>{icon}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

/** A small, looping sketch of the product: story → map → file card. Purely illustrative. */
function HeroPreview() {
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % 3), 3600);
    return () => clearInterval(t);
  }, [paused]);
  const names = ["Story", "Map", "File"];
  return (
    <div className="preview" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="preview-card" aria-label="Preview of a PR walkthrough">
        <div style={{ display: "flex", gap: 6, marginBottom: 12, alignItems: "center" }}>
          {names.map((n, i) => (
            <button key={n} className="pv-tab" aria-pressed={frame === i} onClick={() => setFrame(i)}>{n}</button>
          ))}
          <span className="spacer" />
          <span className="mono muted" style={{ fontSize: 11.5 }}>gitdiagram#205</span>
        </div>
        <div className="pv-stage" key={frame}>
          {frame === 0 && (
            <div>
              <div className="kicker">Chapter 2 of 6</div>
              <div className="hand" style={{ fontSize: 34, lineHeight: 1, margin: "4px 0 8px" }}>The core change</div>
              <p style={{ margin: 0, fontSize: 15.5 }}>MainCard turns its mobile action row into an equal two-column grid — full-width 44px buttons, zoom on one row. <Prov p="ai" compact /></p>
              <div className="pv-progress"><span style={{ width: "33%" }} /></div>
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <span className="chip core">main-card.tsx</span>
                <span className="chip mono">+32 −30</span>
                <span className="chip" style={{ background: "var(--yellow)" }}>376px → 278px <Prov p="author" compact /></span>
              </div>
            </div>
          )}
          {frame === 1 && (
            <svg viewBox="0 0 420 170" width="100%" aria-hidden>
              <text x="10" y="16" className="pv-col">User interface</text>
              <text x="290" y="16" className="pv-col">Tests</text>
              <RoughBox x={10} y={28} w={150} h={46} fill="#fef3c7" seed={2} />
              <text x="22" y="56" className="pv-node">main-card.tsx</text>
              <RoughBox x={10} y={104} w={150} h={46} fill="#fef3c7" seed={4} />
              <text x="22" y="132" className="pv-node">export-dropdown</text>
              <RoughBox x={290} y={28} w={120} h={46} fill="#fff" seed={6} dashed />
              <text x="300" y="56" className="pv-node">main-card.test</text>
              <path d="M85 74 C 85 90, 85 90, 85 104" stroke="#161616" strokeWidth="1.6" fill="none" markerEnd="url(#pvA)" />
              <path d="M290 51 C 230 51, 220 51, 160 51" stroke="#161616" strokeWidth="1.6" fill="none" strokeDasharray="0" markerEnd="url(#pvA)" />
              <defs><marker id="pvA" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10" fill="none" stroke="#161616" strokeWidth="1.6" /></marker></defs>
            </svg>
          )}
          {frame === 2 && (
            <div style={{ display: "grid", gap: 8 }}>
              <div className="box why" style={{ padding: "8px 12px" }}><div className="label">Why this file changes</div><p style={{ fontSize: 14 }}>Actions stacked at uneven widths on phones. <Prov p="ai" compact /></p></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 20px 1fr", alignItems: "center" }}>
                <div className="box io" style={{ padding: "8px 12px" }}><div className="label">Input</div><p style={{ fontSize: 13.5 }}>p-4, text-base</p></div>
                <SketchArrow w={20} h={14} seed={5} />
                <div className="box this" style={{ padding: "8px 12px" }}><div className="label">This file</div><p style={{ fontSize: 13.5 }}>h-11 w-full <Prov p="verified" compact /></p></div>
              </div>
              <div className="mono" style={{ fontSize: 12 }}><span className="del">- p-4 text-base</span><br /><span className="add">+ h-11 w-full px-3 text-sm sm:p-4</span></div>
            </div>
          )}
        </div>
      </div>
      <div className="preview-sticky" style={{ right: -6, top: -18 }}>every claim has a source ✓</div>
      <div className="preview-sticky" style={{ left: -14, bottom: -20, background: "var(--mint)", transform: "rotate(3deg)" }}>no AI needed for facts</div>
    </div>
  );
}
