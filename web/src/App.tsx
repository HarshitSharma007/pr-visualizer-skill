import { useCallback, useEffect, useRef, useState } from "react";
import { analyze } from "./core/analyze";
import { primeContents } from "./core/contents";
import { fetchBundle, GitHubError, parsePrUrl } from "./core/github";
import { applyHandoff, loadGist, parseImport, type Imported } from "./core/handoff";
import type { Walkthrough } from "./core/types";
import { EXAMPLES } from "./examples";
import { DEFAULT_MODEL, narrate } from "./narrate/claude";
import { SketchSpinner, Toaster, toast, useLocal } from "./ui/common";
import { Landing } from "./ui/Landing";
import { PRView, TABS, type TabId } from "./ui/PRView";
import { Settings } from "./ui/Settings";

/* ---------------- routing (hash — works on any static host, and links are shareable) ---------------- */
export type Route =
  | { page: "home" }
  | { page: "pr"; owner: string; repo: string; n: number; tab: TabId; file?: string }
  | { page: "example"; id: string; tab: TabId; file?: string }
  | { page: "gist"; id: string; tab: TabId; file?: string }
  | { page: "local"; tab: TabId; file?: string };

const isTab = (t?: string): t is TabId => !!t && TABS.some((x) => x.id === t);

export function parseHash(h: string): Route {
  const [path] = h.replace(/^#\/?/, "").split("?");
  const p = path.split("/").map(decodeURIComponent);
  const tabFile = (i: number) => ({ tab: isTab(p[i]) ? p[i] : "story", file: p[i] === "files" && p[i + 1] ? p.slice(i + 1).join("/") : undefined });
  if (p[0] === "pr" && p[3] && /^\d+$/.test(p[3])) return { page: "pr", owner: p[1], repo: p[2], n: +p[3], ...tabFile(4) } as Route;
  if (p[0] === "example" && p[1]) return { page: "example", id: p[1], ...tabFile(2) } as Route;
  if (p[0] === "gist" && p[1]) return { page: "gist", id: p[1], ...tabFile(2) } as Route;
  if (p[0] === "local") return { page: "local", ...tabFile(1) } as Route;
  return { page: "home" };
}

export function routeBase(r: Route): string {
  switch (r.page) {
    case "pr": return `#/pr/${r.owner}/${r.repo}/${r.n}`;
    case "example": return `#/example/${r.id}`;
    case "gist": return `#/gist/${r.id}`;
    case "local": return `#/local`;
    default: return "#/";
  }
}
const loadKey = (r: Route) => (r.page === "home" ? "" : routeBase(r));

export function go(hash: string) {
  if (location.hash !== hash) location.hash = hash;
}

/* ---------------- app ---------------- */
interface Loaded {
  key: string;
  w: Walkthrough;
}

const memo = new Map<string, Walkthrough>();
let pendingImport: Imported | null = null;

export default function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const [data, setData] = useState<Loaded | null>(null);
  const [progress, setProgress] = useState<string>("");
  const [error, setError] = useState<{ msg: string; kind?: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ghToken, setGhToken] = useLocal("prviz:gh-token");
  const [aiKey, setAiKey] = useLocal("prviz:anthropic-key");
  const [model, setModel] = useLocal("prviz:model", DEFAULT_MODEL);
  const [narrating, setNarrating] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  const key = loadKey(route);
  const load = useCallback(async () => {
    if (!key) return;
    if (memo.has(key)) {
      setData({ key, w: memo.get(key)! });
      return;
    }
    setData(null);
    setError(null);
    setProgress("Getting ready");
    try {
      let w: Walkthrough;
      const fromImport = async (imp: Imported): Promise<Walkthrough> => {
        if (imp.type === "walkthrough") return imp.w;
        const ref = parsePrUrl(imp.h.pr.url);
        if (!ref) throw new Error(`The hand-off file's PR URL isn't a GitHub pull request: ${imp.h.pr.url}`);
        const bundle = await fetchBundle(ref, ghToken || undefined, setProgress);
        primeContents(bundle);
        return applyHandoff(analyze(bundle), imp.h);
      };
      if (route.page === "pr") {
        const bundle = await fetchBundle({ owner: route.owner, repo: route.repo, number: route.n }, ghToken || undefined, setProgress);
        setProgress("Analyzing the change");
        primeContents(bundle);
        w = analyze(bundle);
        const cached = readNarr(w);
        if (cached) w = { ...w, narrative: cached };
      } else if (route.page === "example") {
        const ex = EXAMPLES.find((e) => e.id === route.id);
        if (!ex?.load) throw new Error(`No example called “${route.id}”.`);
        setProgress("Opening the example");
        const { bundle, narrative } = await ex.load();
        primeContents(bundle);
        w = analyze(bundle);
        const cached = readNarr(w);
        w = { ...w, narrative: narrative ?? cached ?? undefined };
      } else if (route.page === "gist") {
        setProgress("Reading the gist");
        w = await fromImport(await loadGist(route.id, ghToken || undefined));
      } else {
        if (!pendingImport) {
          go("#/");
          return;
        }
        w = await fromImport(pendingImport);
      }
      memo.set(key, w);
      setData({ key, w });
    } catch (e) {
      const kind = e instanceof GitHubError ? e.kind : undefined;
      setError({ msg: e instanceof Error ? e.message : String(e), kind });
    } finally {
      setProgress("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ghToken]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    document.title = data && route.page !== "home" ? `#${data.w.pr.number} ${data.w.pr.title} — PR Visualizer` : "PR Visualizer — Understand any PR. Visually.";
  }, [data, route.page]);

  const explain = useCallback(async () => {
    if (!data) return;
    if (!aiKey) {
      setSettingsOpen(true);
      toast("Add an Anthropic API key to generate explanations");
      return;
    }
    abort.current?.abort();
    abort.current = new AbortController();
    setNarrating(true);
    try {
      const narrative = await narrate(data.w, aiKey, model || DEFAULT_MODEL, abort.current.signal);
      const w = { ...data.w, narrative };
      memo.set(data.key, w);
      writeNarr(w);
      setData({ key: data.key, w });
      toast("Explanations added — look for the ✦ AI badge");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast(`Couldn't generate explanations: ${(e as Error).message}`);
    } finally {
      setNarrating(false);
    }
  }, [data, aiKey, model]);

  const openImport = (imp: Imported) => {
    pendingImport = imp;
    memo.delete("#/local");
    if (location.hash.startsWith("#/local")) void load();
    else go("#/local");
  };
  const importText = (text: string) => {
    try {
      openImport(parseImport(text));
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      <TopBar onSettings={() => setSettingsOpen(true)} ghToken={!!ghToken} aiKey={!!aiKey} />
      {route.page === "home" ? (
        <Landing ghToken={ghToken} onImport={importText} onSettings={() => setSettingsOpen(true)} />
      ) : error ? (
        <ErrorState error={error} onRetry={load} onSettings={() => setSettingsOpen(true)} />
      ) : !data || data.key !== key ? (
        <div className="loading">
          <div>
            <SketchSpinner />
            <div className="hand">Sketching the story…</div>
            <p className="muted" aria-live="polite">{progress || "Loading"}</p>
          </div>
        </div>
      ) : (
        <PRView
          w={data.w}
          route={route as Exclude<Route, { page: "home" }>}
          onExplain={explain}
          narrating={narrating}
          hasAiKey={!!aiKey}
        />
      )}
      {settingsOpen && (
        <Settings
          onClose={() => setSettingsOpen(false)}
          ghToken={ghToken}
          setGhToken={setGhToken}
          aiKey={aiKey}
          setAiKey={setAiKey}
          model={model}
          setModel={setModel}
        />
      )}
      <Toaster />
    </>
  );
}

const narrKey = (w: Walkthrough) => `prviz:narr:${w.pr.owner}/${w.pr.repo}#${w.pr.number}@${w.pr.headSha.slice(0, 12)}`;
function readNarr(w: Walkthrough) {
  try {
    const s = localStorage.getItem(narrKey(w));
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}
function writeNarr(w: Walkthrough) {
  try {
    localStorage.setItem(narrKey(w), JSON.stringify(w.narrative));
  } catch {
    /* quota or storage disabled — narrative stays in memory */
  }
}

function TopBar({ onSettings, ghToken, aiKey }: { onSettings: () => void; ghToken: boolean; aiKey: boolean }) {
  return (
    <header className="topbar">
      <div className="topbar-in">
        <a className="logo" href="#/" aria-label="PR Visualizer home">
          <Logo />
          <span className="word">PR Visualizer</span>
          <span className="tag">beta</span>
        </a>
        <span className="spacer" />
        <a className="btn ghost sm hide-sm" href="https://github.com/HarshitSharma007/pr-visualizer-skill" target="_blank" rel="noreferrer">
          GitHub ↗
        </a>
        <button className="btn sm" onClick={onSettings} title="GitHub token and AI key">
          <span className={`status-dot ${ghToken ? "on" : ""}`} aria-hidden /> GitHub
          <span className={`status-dot ${aiKey ? "on" : ""}`} aria-hidden style={{ marginLeft: 4 }} /> AI
          <span aria-hidden>⚙</span>
        </button>
      </div>
    </header>
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <rect x="3" y="5" width="34" height="30" rx="8" fill="#fef3c7" stroke="#161616" strokeWidth="2" />
      <path d="M12 14 v12 M12 14 c 7 0 9 6 16 6" fill="none" stroke="#161616" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="14" r="3" fill="#ede9fe" stroke="#161616" strokeWidth="1.8" />
      <circle cx="12" cy="27" r="3" fill="#d1fae5" stroke="#161616" strokeWidth="1.8" />
      <circle cx="28" cy="20" r="3" fill="#ffe4d6" stroke="#161616" strokeWidth="1.8" />
    </svg>
  );
}

function ErrorState({ error, onRetry, onSettings }: { error: { msg: string; kind?: string }; onRetry: () => void; onSettings: () => void }) {
  return (
    <div className="loading">
      <div style={{ maxWidth: 560 }}>
        <div className="hand" style={{ fontSize: 44 }}>Hmm, that didn't work.</div>
        <p className="url-err" style={{ margin: "16px auto" }}>{error.msg}</p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          {(error.kind === "rate-limit" || error.kind === "not-found" || error.kind === "auth") && (
            <button className="btn yellow" onClick={onSettings}>Add a GitHub token</button>
          )}
          <button className="btn" onClick={onRetry}>Try again</button>
          <a className="btn ghost" href="#/">Back home</a>
        </div>
      </div>
    </div>
  );
}
