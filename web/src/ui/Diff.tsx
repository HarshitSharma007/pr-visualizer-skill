import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { getContent } from "../core/contents";
import type { AnalyzedFile, DiffLine, Hunk, PRMeta } from "../core/types";

export type DiffMode = "unified" | "split" | "full";

/** Pair deletions with additions inside each hunk for side-by-side view. */
function splitRows(h: Hunk): { l?: DiffLine; r?: DiffLine }[] {
  const rows: { l?: DiffLine; r?: DiffLine }[] = [];
  let dels: DiffLine[] = [];
  let adds: DiffLine[] = [];
  const flush = () => {
    const n = Math.max(dels.length, adds.length);
    for (let i = 0; i < n; i++) rows.push({ l: dels[i], r: adds[i] });
    dels = [];
    adds = [];
  };
  for (const l of h.lines) {
    if (l.kind === "del") dels.push(l);
    else if (l.kind === "add") adds.push(l);
    else {
      flush();
      if (l.kind === "ctx") rows.push({ l, r: l });
    }
  }
  flush();
  return rows;
}

export function DiffView({ file, pr, mode, focus }: { file: AnalyzedFile; pr: PRMeta; mode: DiffMode; focus?: { line: number; nonce: number } | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);
  const total = file.hunks.reduce((a, h) => a + h.lines.length, 0);
  const LIMIT = 1500;

  useEffect(() => {
    if (!focus || !ref.current) return;
    const t = setTimeout(() => {
      const row = ref.current?.querySelector<HTMLElement>(`[data-new="${focus.line}"]`) ?? ref.current?.querySelector<HTMLElement>(`[data-old="${focus.line}"]`);
      if (!row) return;
      row.scrollIntoView({ block: "center", behavior: "smooth" });
      row.classList.remove("flash");
      void row.offsetWidth;
      row.classList.add("flash");
    }, 80);
    return () => clearTimeout(t);
  }, [focus, mode]);

  if (mode === "full") return <FullFile file={file} pr={pr} focus={focus} />;
  if (file.patchMissing || (!file.hunks.length && file.additions + file.deletions > 0))
    return <div className="nopatch">Changed — patch unavailable. GitHub doesn't return a text diff for this file (binary or too large), so nothing here is explained from guesses. <a href={`${pr.url}/files`} target="_blank" rel="noreferrer">Open on GitHub ↗</a></div>;
  if (!file.hunks.length) return <div className="nopatch">{file.status === "renamed" ? `Renamed from ${file.previous_filename} with no content changes.` : "No line changes."}</div>;

  let budget = showAll ? Infinity : LIMIT;
  return (
    <div className={`diff ${mode === "split" ? "split" : ""}`} ref={ref}>
      <table>
        <tbody>
          {file.hunks.map((h, hi) => {
            if (budget <= 0) return null;
            const header = (
              <tr className="hunk">
                <td colSpan={mode === "split" ? 4 : 3}>
                  {h.header.replace(/ ?@@ .*$/, " @@")} <span style={{ opacity: 0.8 }}>{h.context}</span>
                </td>
              </tr>
            );
            if (mode === "split") {
              const rows = splitRows(h);
              budget -= rows.length;
              return (
                <Fragment key={hi}>
                  {header}
                  {rows.map((r, i) => (
                    <tr key={i} data-new={r.r?.newNo} data-old={r.l?.oldNo}>
                      <td className="ln">{r.l?.oldNo ?? ""}</td>
                      <td className={`code ${r.l ? (r.l.kind === "del" ? "d" : "") : "empty"}`}>{r.l ? r.l.text || " " : ""}</td>
                      <td className="ln">{r.r?.newNo ?? ""}</td>
                      <td className={`code ${r.r ? (r.r.kind === "add" ? "a" : "") : "empty"}`}>{r.r ? r.r.text || " " : ""}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            }
            budget -= h.lines.length;
            return (
              <Fragment key={hi}>
                {header}
                {h.lines.map((l, i) =>
                  l.kind === "meta" ? (
                    <tr key={i}><td className="ln" /><td className="ln" /><td className="code muted">{l.text}</td></tr>
                  ) : (
                    <tr key={i} className={l.kind} data-new={l.newNo} data-old={l.oldNo}>
                      <td className="ln">{l.oldNo ?? ""}</td>
                      <td className="ln">{l.newNo ?? ""}</td>
                      <td className="code"><span className="mk">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>{l.text || " "}</td>
                    </tr>
                  ),
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!showAll && total > LIMIT && (
        <div className="nopatch"><button className="btn sm" onClick={() => setShowAll(true)}>Show all {total.toLocaleString()} diff lines</button></div>
      )}
    </div>
  );
}

/** Whole file, base or head, with changed lines marked — the honest "before / after" of code. */
function FullFile({ file, pr, focus }: { file: AnalyzedFile; pr: PRMeta; focus?: { line: number; nonce: number } | null }) {
  const [side, setSide] = useState<"base" | "head">(file.status === "removed" ? "base" : "head");
  const [text, setText] = useState<string | null | undefined>(undefined);
  const ref = useRef<HTMLDivElement>(null);
  const path = side === "base" ? file.previous_filename ?? file.filename : file.filename;
  useEffect(() => {
    let live = true;
    setText(undefined);
    if ((side === "base" && file.status === "added") || (side === "head" && file.status === "removed")) {
      setText(null);
      return;
    }
    getContent(pr, path, side).then((t) => live && setText(t));
    return () => {
      live = false;
    };
  }, [pr, path, side, file.status]);
  const marks = useMemo(() => {
    const s = new Set<number>();
    for (const h of file.hunks) for (const l of h.lines) if ((side === "head" && l.kind === "add") || (side === "base" && l.kind === "del")) s.add((side === "head" ? l.newNo : l.oldNo)!);
    return s;
  }, [file, side]);
  useEffect(() => {
    if (!focus || text == null || side !== "head") return;
    const row = ref.current?.querySelector<HTMLElement>(`[data-new="${focus.line}"]`);
    row?.scrollIntoView({ block: "center" });
    row?.classList.add("flash");
  }, [focus, text, side]);

  return (
    <div>
      <div className="diffbar" style={{ borderTop: "1px solid var(--hair)" }}>
        <div className="seg" role="group" aria-label="Which version">
          <button aria-pressed={side === "base"} onClick={() => setSide("base")}>Before (base)</button>
          <button aria-pressed={side === "head"} onClick={() => setSide("head")}>After (head)</button>
        </div>
        <span className="muted" style={{ fontSize: 13 }}>{side === "head" ? "Green lines were added by this PR." : "Red lines are removed or replaced by this PR."}</span>
      </div>
      {text === undefined ? (
        <div className="nopatch">Loading the {side === "base" ? "original" : "new"} file…</div>
      ) : text === null ? (
        <div className="nopatch">{side === "base" ? "This file didn't exist before the PR." : "This file is deleted by the PR."}</div>
      ) : text.length > 400_000 ? (
        <div className="nopatch">File is too large to show here. <a href={`https://github.com/${side === "head" ? pr.headRepo : `${pr.owner}/${pr.repo}`}/blob/${side === "head" ? pr.headSha : pr.baseSha}/${path}`} target="_blank" rel="noreferrer">Open on GitHub ↗</a></div>
      ) : (
        <div className="diff" ref={ref} style={{ maxHeight: 640, overflow: "auto" }}>
          <table>
            <tbody>
              {text.replace(/\n$/, "").split("\n").map((t, i) => (
                <tr key={i} className={marks.has(i + 1) ? (side === "head" ? "add" : "del") : ""} data-new={side === "head" ? i + 1 : undefined}>
                  <td className="ln">{i + 1}</td>
                  <td className="code">{t || " "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
