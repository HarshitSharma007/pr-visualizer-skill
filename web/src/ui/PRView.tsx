import { useCallback, useEffect, useMemo, useState } from "react";
import { go, routeBase, type Route } from "../App";
import { download } from "../core/handoff";
import { fallbackIntent, fallbackStory } from "../core/story";
import type { Claim, Group, StoryStep, Walkthrough } from "../core/types";
import { BeforeAfter } from "./BeforeAfter";
import { Delta, toast } from "./common";
import { Evidence } from "./Evidence";
import { Files } from "./Files";
import { StoryMapView } from "./StoryMap";
import { Story } from "./Story";

export const TABS = [
  { id: "story", label: "Story", icon: "▶" },
  { id: "map", label: "Map", icon: "◇" },
  { id: "files", label: "Files", icon: "≡" },
  { id: "change", label: "Before / After", icon: "⇄" },
  { id: "evidence", label: "Evidence", icon: "✓" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

/** Everything a tab needs, with narrative-or-fallback already resolved. */
export interface Ctx {
  w: Walkthrough;
  intent: Claim;
  story: StoryStep[];
  storyIsFallback: boolean;
  groupName: (g: Group) => { name: string; ai: boolean };
  /** open a file (optionally at a head line) in the Files tab */
  openFile: (path: string, line?: number) => void;
  /** jump to "path:12" / "path:12-30" / "path"; returns false if it isn't a file in this PR */
  jump: (ref: string) => boolean;
  setTab: (t: TabId) => void;
  focusLine: { path: string; line: number; nonce: number } | null;
  onExplain: () => void;
  narrating: boolean;
  hasAiKey: boolean;
}

type PRRoute = Exclude<Route, { page: "home" }>;

export function PRView({ w, route, onExplain, narrating, hasAiKey }: { w: Walkthrough; route: PRRoute; onExplain: () => void; narrating: boolean; hasAiKey: boolean }) {
  const base = routeBase(route);
  const [focusLine, setFocusLine] = useState<Ctx["focusLine"]>(null);
  const known = useMemo(() => new Set(w.files.map((f) => f.filename)), [w]);

  const setTab = useCallback((t: TabId) => go(`${base}/${t}`), [base]);
  const openFile = useCallback(
    (path: string, line?: number) => {
      go(`${base}/files/${path.split("/").map(encodeURIComponent).join("/")}`);
      if (line) setFocusLine({ path, line, nonce: Date.now() });
      else setFocusLine(null);
    },
    [base],
  );
  const jump = useCallback(
    (ref: string) => {
      const m = /^(.+?)(?::(\d+)(?:-\d+)?)?(?:\s*\(base\))?$/.exec(ref.trim());
      if (!m || !known.has(m[1])) return false;
      openFile(m[1], m[2] ? +m[2] : undefined);
      return true;
    },
    [known, openFile],
  );

  const ctx: Ctx = useMemo(() => {
    const n = w.narrative;
    const story = n?.story?.length ? n.story : fallbackStory(w);
    return {
      w,
      intent: n?.intent ?? fallbackIntent(w),
      story,
      storyIsFallback: !n?.story?.length,
      groupName: (g) => {
        const r = n?.groups?.[g.id]?.name;
        return r ? { name: r, ai: true } : { name: g.name, ai: false };
      },
      openFile,
      jump,
      setTab,
      focusLine,
      onExplain,
      narrating,
      hasAiKey,
    };
  }, [w, openFile, jump, setTab, focusLine, onExplain, narrating, hasAiKey]);

  // keyboard: 1–5 switch tabs
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      const i = Number(e.key) - 1;
      if (i >= 0 && i < TABS.length) setTab(TABS[i].id);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [setTab]);

  useEffect(() => {
    scrollTo({ top: 0 });
  }, [route.tab]);

  const pr = w.pr;
  const share = async () => {
    if (route.page === "local") {
      toast("Imported files aren't hosted. Download the JSON and put it in a public gist, then share #/gist/<id>.");
      return;
    }
    try {
      await navigator.clipboard.writeText(location.href);
      toast("Link copied");
    } catch {
      toast(location.href);
    }
  };
  const aiNarr = !!w.narrative && w.narrative.generator.includes("PR Visualizer Web");

  return (
    <main>
      <div className="wrap">
        <div className="prhead">
          <div className="crumbs">
            <a className="mono" href={`https://github.com/${pr.owner}/${pr.repo}`} target="_blank" rel="noreferrer">{pr.owner}/{pr.repo}</a>
            <span className="chip mono">#{pr.number}</span>
            <span className={`chip ${pr.state}`}>{pr.state === "merged" ? "Merged" : pr.state === "closed" ? "Closed" : pr.draft ? "Draft" : "Open"}</span>
            {route.page === "example" && <span className="chip" style={{ background: "var(--yellow)" }}>Saved example</span>}
            {route.page === "local" && <span className="chip" style={{ background: "var(--lavender)" }}>Imported file</span>}
          </div>
          <h1>{pr.title}</h1>
          <div className="meta">
            <span>
              {pr.authorAvatar && <img className="avatar" src={pr.authorAvatar} alt="" />} <b style={{ color: "var(--ink)" }}>{pr.author}</b>
            </span>
            <span className="mono" title="base ← head">{pr.baseRef} ← {pr.headRef}</span>
            <span>{pr.changedFiles} files</span>
            <Delta a={pr.additions} d={pr.deletions} />
            {pr.commits ? <span>{pr.commits} commit{pr.commits === 1 ? "" : "s"}</span> : null}
            <span className="mono" title={`Head commit ${pr.headSha}`}>@{pr.headSha.slice(0, 7)}</span>
          </div>
          <nav className="tabs" role="tablist" aria-label="Views">
            {TABS.map((t, i) => (
              <button key={t.id} className="tab" role="tab" aria-selected={route.tab === t.id} onClick={() => setTab(t.id)}>
                <span aria-hidden>{t.icon}</span> {t.label} <span className="k" aria-hidden>{i + 1}</span>
              </button>
            ))}
            <div className="tabbar-right">
              {(!w.narrative || aiNarr) && (
                <button className="btn sm lav" onClick={onExplain} disabled={narrating} title="Generate plain-language explanations with your Anthropic key">
                  {narrating ? "Explaining…" : aiNarr ? "✦ Re-explain" : "✦ Explain with AI"}
                </button>
              )}
              <button className="btn sm" onClick={share}>Share</button>
              <button className="btn sm" onClick={() => download(`pr-${pr.owner}-${pr.repo}-${pr.number}.walkthrough.json`, w)} title="Download walkthrough.json">↓ JSON</button>
              <a className="btn sm" href={pr.url} target="_blank" rel="noreferrer">GitHub ↗</a>
            </div>
          </nav>
        </div>

        {w.size.largeMode ? (
          <div className="banner warn"><span className="hand">Large PR</span> This PR is too large to review as one unit ({pr.changedFiles} files). This walkthrough is a summary and risk map, not a full review — consider splitting it by module or commit.</div>
        ) : w.size.overThreshold ? (
          <div className="banner warn"><span className="hand">Heads up</span> {w.size.lines.toLocaleString()} changed lines — over the ~400-line mark where review quality drops. Read it group by group.</div>
        ) : null}
        {w.narrative && (
          <div className="banner" style={{ background: "var(--card)" }}>
            <span className="prov ai">✦</span> Explanations by <b>{w.narrative.generator}</b>. They explain the diff; they are not evidence. Facts are badged separately.
          </div>
        )}

        <div key={route.tab} className="tabpanel">
          {route.tab === "story" && <Story ctx={ctx} />}
          {route.tab === "map" && <StoryMapView ctx={ctx} />}
          {route.tab === "files" && <Files ctx={ctx} path={route.file} />}
          {route.tab === "change" && <BeforeAfter ctx={ctx} />}
          {route.tab === "evidence" && <Evidence ctx={ctx} />}
        </div>
      </div>
    </main>
  );
}
