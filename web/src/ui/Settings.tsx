import { useEffect, useState } from "react";
import { DEFAULT_MODEL } from "../narrate/claude";

export function useRateLimit(token: string) {
  const [rl, setRl] = useState<{ remaining: number; limit: number; reset: number } | null | "error">(null);
  useEffect(() => {
    let live = true;
    setRl(null);
    fetch("https://api.github.com/rate_limit", { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => live && setRl({ remaining: j.resources.core.remaining, limit: j.resources.core.limit, reset: j.resources.core.reset * 1000 }))
      .catch(() => live && setRl("error"));
    return () => {
      live = false;
    };
  }, [token]);
  return rl;
}

export function GitHubStatus({ token }: { token: string }) {
  const rl = useRateLimit(token);
  const on = !!token && rl !== "error";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span className={`status-dot ${on ? "on" : ""}`} aria-hidden />
      {token ? (rl === "error" ? "GitHub token rejected" : "GitHub connected") : "GitHub: no token (public repos)"}
      {rl && rl !== "error" && (
        <span className="mono" style={{ fontSize: 12 }}>
          · {rl.remaining}/{rl.limit} calls left
        </span>
      )}
    </span>
  );
}

interface Props {
  onClose: () => void;
  ghToken: string;
  setGhToken: (v: string) => void;
  aiKey: string;
  setAiKey: (v: string) => void;
  model: string;
  setModel: (v: string) => void;
}

export function Settings({ onClose, ghToken, setGhToken, aiKey, setAiKey, model, setModel }: Props) {
  const [gh, setGh] = useState(ghToken);
  const [ai, setAi] = useState(aiKey);
  const [m, setM] = useState(model || DEFAULT_MODEL);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const save = () => {
    setGhToken(gh.trim());
    setAiKey(ai.trim());
    setModel(m.trim() || DEFAULT_MODEL);
    onClose();
  };
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Connections">
        <div style={{ display: "flex", alignItems: "center" }}>
          <h2>Connections</h2>
          <span className="spacer" />
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Everything runs in your browser. Keys are kept in this browser's local storage and sent only to the service they belong to.
        </p>

        <div className="field">
          <label htmlFor="gh">GitHub token <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <input id="gh" type="password" autoComplete="off" placeholder="github_pat_… or ghp_…" value={gh} onChange={(e) => setGh(e.target.value)} />
          <span className="help">
            Public PRs work without one (GitHub allows 60 calls an hour). A fine-grained token with read-only <b>Contents</b> and <b>Pull requests</b> access lifts that to 5,000 and opens private repos. Sent only to api.github.com.
          </span>
          <span className="help"><GitHubStatus token={ghToken} /></span>
        </div>

        <div className="field">
          <label htmlFor="ai">Anthropic API key <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <input id="ai" type="password" autoComplete="off" placeholder="sk-ant-…" value={ai} onChange={(e) => setAi(e.target.value)} />
          <span className="help">
            Adds plain-language explanations: the story, each file's why / input / result, better group names. Every AI sentence is badged <b>✦ AI</b> and never replaces a verified fact. Sent only to api.anthropic.com; you pay for your own usage.
          </span>
        </div>

        <div className="field">
          <label htmlFor="model">Model</label>
          <input id="model" value={m} onChange={(e) => setM(e.target.value)} />
          <span className="help">Default {DEFAULT_MODEL}.</span>
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn yellow" onClick={save}>Save</button>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
        </div>

        <div className="panel" style={{ marginTop: 28, background: "var(--lavender)" }}>
          <h3>Have a coding agent?</h3>
          <p style={{ margin: 0, fontSize: 14.5 }}>
            The <a href="https://github.com/HarshitSharma007/pr-visualizer-skill" target="_blank" rel="noreferrer">PR Visualizer skill</a> runs inside Claude Code and friends, where it can parse ASTs and run Semgrep and gitleaks. Ask it for a <code>handoff.json</code> and drop that file on the home page: the facts are recomputed here, and the skill's explanations and scanner results are layered on top.
          </p>
        </div>
      </aside>
    </>
  );
}
