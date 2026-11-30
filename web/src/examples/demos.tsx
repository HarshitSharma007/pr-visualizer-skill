import { useState } from "react";

/**
 * App demos for specific PRs (SKILL.md "Making the app demo"). Each one declares what it is —
 * a mock is always labelled a mock. Keyed by owner/repo#number.
 */
export interface Demo {
  kind: "mock" | "screenshot";
  label: string;
  Component: (p: { state: "before" | "after" }) => React.ReactElement;
}

function GitdiagramCard({ state }: { state: "before" | "after" }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(true);
  const after = state === "after";
  const btn: React.CSSProperties = { border: "1.5px solid #161616", borderRadius: 10, background: "#ede9fe", color: "#161616", fontWeight: 600, fontSize: after ? 13.5 : 15, padding: after ? "0 10px" : "14px 16px", height: after ? 44 : undefined, width: "100%" };
  const sw = (
    <button type="button" role="switch" aria-checked={zoom} aria-label="Enable Zoom" onClick={() => setZoom(!zoom)} style={{ width: 46, height: 26, border: "1.5px solid #161616", borderRadius: 20, background: zoom ? "#bbf7d0" : "#e5e7eb", color: "#161616", display: "flex", justifyContent: zoom ? "flex-end" : "flex-start", alignItems: "center", padding: "0 3px" }}>
      <span style={{ width: 16, height: 16, borderRadius: 9, background: "#fff", border: "1.5px solid #161616" }} />
    </button>
  );
  return (
    <div className="phone">
      <div className="phone-notch" />
      <p className="mono" style={{ fontSize: 11, textAlign: "center", margin: "0 0 10px", color: "#374151" }}>gitdiagram.com · repo page · 390px</p>
      <div style={{ border: "1.5px solid #161616", borderRadius: 14, padding: 12, background: "#fff", transition: "all .3s" }}>
        <div className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>ahmedkhaleel2004 / gitdiagram</div>
        <div style={{ height: 70, margin: "10px 0", border: "1.5px dashed #c4b5fd", borderRadius: 10, display: "grid", placeItems: "center", fontSize: 13, color: "#374151" }}>[ diagram ]</div>
        <div style={{ display: "grid", gridTemplateColumns: after ? "1fr 1fr" : "1fr", gap: after ? 10 : 12 }}>
          <button type="button" style={btn}>{after ? "Regenerate" : "Regenerate Diagram"}</button>
          <button type="button" style={btn} onClick={() => setOpen(!open)} aria-expanded={open}>{after ? "Export" : "Export Diagram"} ▾</button>
        </div>
        {after ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #e5e7eb", marginTop: 12, paddingTop: 10 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Enable Zoom</span>
            {sw}
          </div>
        ) : (
          <div style={{ borderTop: "1px solid #e5e7eb", marginTop: 14, paddingTop: 12, display: "grid", gap: 10 }}>
            <span style={{ fontSize: 15, fontWeight: 600 }}>Enable Zoom</span>
            {sw}
          </div>
        )}
        {open && (
          <div style={{ borderTop: "1px dashed #d9d9d9", marginTop: 12, paddingTop: 12, display: "grid", gap: after ? 10 : 16 }}>
            <button type="button" style={{ ...btn, background: "#fff" }}>Copy Mermaid code</button>
            <button type="button" style={{ ...btn, background: "#fff" }}>Download PNG</button>
            <span style={{ fontSize: after ? 12 : 14, color: "#374151" }}>Last generated · Actual cost</span>
          </div>
        )}
      </div>
      <p style={{ textAlign: "center", fontSize: 12.5, margin: "10px 0 0", color: "#374151" }}>Tap Export to open the panel</p>
    </div>
  );
}

export const DEMOS: Record<string, Demo> = {
  "ahmedkhaleel2004/gitdiagram#205": {
    kind: "mock",
    label: "Mock — recreated UI from the diff, not a screenshot. Tap Before / After and Export. Heights are the author's measurements.",
    Component: GitdiagramCard,
  },
};
