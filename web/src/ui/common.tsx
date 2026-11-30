import { useEffect, useMemo, useState, type ReactNode } from "react";
import rough from "roughjs";
import type { AnalyzedFile, Bucket, Claim, Provenance } from "../core/types";

export const PROV: Record<Provenance, { label: string; icon: string; tip: string }> = {
  verified: { label: "Verified", icon: "✓", tip: "Computed from the GitHub API, the real diff or parsed source. A fact." },
  author: { label: "Author's claim", icon: "✎", tip: "Stated by the PR author (description or commit). Not re-checked here." },
  heuristic: { label: "Heuristic", icon: "≈", tip: "A deterministic rule that can be wrong (naming match, hunk header, path alias). Verify." },
  ai: { label: "AI explanation", icon: "✦", tip: "Written by a model from the diff. An explanation, not evidence." },
  "not-run": { label: "Not run", icon: "○", tip: "The check that would produce this did not run. Never a pass." },
};

export function Prov({ p, compact }: { p: Provenance; compact?: boolean }) {
  const m = PROV[p];
  return (
    <span className={`prov ${p}`} title={m.tip} aria-label={`${m.label}: ${m.tip}`}>
      <span aria-hidden>{m.icon}</span>
      {!compact && m.label}
    </span>
  );
}

export function EvRefs({ refs, onJump }: { refs?: string[]; onJump?: (ref: string) => unknown }) {
  if (!refs?.length) return null;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", marginTop: 6 }}>
      {refs.map((r) =>
        onJump && /:\d/.test(r) ? (
          <button key={r} className="evref" onClick={() => onJump(r)} title="Show in diff">
            {r}
          </button>
        ) : (
          <span key={r} className="evref" style={{ cursor: "default" }}>
            {r}
          </span>
        ),
      )}
    </span>
  );
}

export function ClaimText({ c, onJump, block, bare }: { c?: Claim; onJump?: (ref: string) => unknown; block?: boolean; bare?: boolean }) {
  if (!c) return null;
  const Tag = block ? "div" : "span";
  return (
    <Tag>
      {c.text}{bare ? null : <> <Prov p={c.source} compact /></>}
      {c.evidence?.length ? (
        <div>
          <EvRefs refs={c.evidence} onJump={onJump} />
        </div>
      ) : null}
    </Tag>
  );
}

export function BucketChip({ b }: { b: Bucket }) {
  const label = { core: "Core — read closely", supporting: "Supporting — scan", mechanical: "Mechanical — skim" }[b];
  return <span className={`chip ${b}`}>{label}</span>;
}

export function StatusChip({ f }: { f: Pick<AnalyzedFile, "status"> }) {
  const map: Record<string, [string, string]> = {
    added: ["+ New", "var(--add-bg)"],
    removed: ["− Removed", "var(--del-bg)"],
    renamed: ["↪ Renamed", "var(--lavender)"],
    copied: ["⧉ Copied", "var(--lavender)"],
  };
  const [label, bg] = map[f.status] ?? ["Δ Changed", "#fff7e6"];
  return (
    <span className="chip" style={{ background: bg }}>
      {label}
    </span>
  );
}

export function Delta({ a, d }: { a: number; d: number }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      <span className="add">+{a}</span> <span className="del">−{d}</span>
    </span>
  );
}

export const baseName = (p: string) => p.split("/").pop() ?? p;

/** Hand-drawn arrow (deterministic seed so it never jitters between renders). */
export function SketchArrow({ w = 38, h = 20, seed = 3, vertical }: { w?: number; h?: number; seed?: number; vertical?: boolean }) {
  const d = useMemo(() => {
    const gen = rough.generator();
    const o = { roughness: 1.1, seed, stroke: "#161616", strokeWidth: 1.6, bowing: 1.4 };
    const shapes = vertical
      ? [gen.line(w / 2, 2, w / 2, h - 3, o), gen.line(w / 2, h - 3, w / 2 - 6, h - 10, o), gen.line(w / 2, h - 3, w / 2 + 6, h - 10, o)]
      : [gen.line(2, h / 2, w - 3, h / 2, o), gen.line(w - 3, h / 2, w - 10, h / 2 - 6, o), gen.line(w - 3, h / 2, w - 10, h / 2 + 6, o)];
    return shapes.flatMap((s) => gen.toPaths(s));
  }, [w, h, seed, vertical]);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="flowarrow">
      {d.map((p, i) => (
        <path key={i} d={p.d} stroke={p.stroke} strokeWidth={p.strokeWidth} fill="none" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function Squiggle({ color = "#c4b5fd" }: { color?: string }) {
  const paths = useMemo(() => {
    const gen = rough.generator();
    return gen.toPaths(gen.curve([[0, 14], [60, 6], [130, 16], [200, 7], [280, 15], [340, 9]], { roughness: 1.4, seed: 7, stroke: color, strokeWidth: 7 }));
  }, [color]);
  return (
    <svg viewBox="0 0 340 24" preserveAspectRatio="none" aria-hidden>
      {paths.map((p, i) => (
        <path key={i} d={p.d} stroke={p.stroke} strokeWidth={p.strokeWidth} fill="none" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function SketchSpinner() {
  return (
    <svg className="sketch-spinner" viewBox="0 0 100 100" aria-hidden>
      <path d="M20 30 C 30 10, 60 10, 70 30 S 85 70, 60 78 S 20 80, 25 55" fill="none" stroke="#161616" strokeWidth="3" strokeLinecap="round" />
      <circle cx="20" cy="30" r="7" fill="#ede9fe" stroke="#161616" strokeWidth="2.5" />
      <circle cx="70" cy="30" r="7" fill="#fef3c7" stroke="#161616" strokeWidth="2.5" />
      <circle cx="25" cy="55" r="7" fill="#d1fae5" stroke="#161616" strokeWidth="2.5" />
    </svg>
  );
}

export function useLocal(key: string, initial = ""): [string, (v: string) => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(key) ?? initial;
    } catch {
      return initial;
    }
  });
  const set = (nv: string) => {
    setV(nv);
    try {
      if (nv) localStorage.setItem(key, nv);
      else localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  };
  return [v, set];
}

let toastSetter: ((s: string | null) => void) | null = null;
export function toast(msg: string) {
  toastSetter?.(msg);
}
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2200);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? (
    <div className="toast" role="status">
      {msg}
    </div>
  ) : null;
}

export function Section({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <section className="section" style={style}>
      {children}
    </section>
  );
}
