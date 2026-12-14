import { useEffect, useRef, useState } from "react";
import { useStudio } from "../context.ts";
import { DocBody } from "./DocBody.tsx";

interface Props {
  docKey: string;
  focus: { doc: string; line?: number; nonce: number } | null;
  onQuote: (doc: string, quote: string) => void;
}

export function Reader({ docKey, focus, onQuote }: Props) {
  const studio = useStudio();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [float, setFloat] = useState<{ x: number; y: number; doc: string; quote: string } | null>(null);
  const doc = studio.docs.get(docKey);

  useEffect(() => {
    if (!focus || focus.doc !== docKey || !bodyRef.current) return;
    if (!focus.line) {
      window.scrollTo({ top: 0 });
      return;
    }
    const line = focus.line;
    const hits = Array.from(bodyRef.current.querySelectorAll<HTMLElement>('[data-top="1"][data-start]')).filter(
      (el) => Number(el.dataset.start) <= line && Number(el.dataset.end) >= line,
    );
    const el = hits[hits.length - 1];
    if (el) {
      el.scrollIntoView({ block: "center" });
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
    }
  }, [focus, docKey]);

  useEffect(() => {
    const clear = () => setFloat(null);
    window.addEventListener("scroll", clear, { passive: true });
    return () => window.removeEventListener("scroll", clear);
  }, []);

  const onMouseUp = () => {
    const sel = window.getSelection();
    const quote = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
    if (!sel || quote.length < 3 || sel.rangeCount === 0) return setFloat(null);
    const node = sel.anchorNode;
    const el = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-doc]");
    if (!el?.dataset.doc) return setFloat(null);
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    setFloat({ x: rect.left + rect.width / 2, y: rect.top, doc: el.dataset.doc, quote: quote.slice(0, 800) });
  };

  if (!doc) return <div className="muted">找不到 {docKey}</div>;
  const out = (studio.handoffs.get(docKey) ?? []).length;
  const inc = (studio.incoming.get(docKey) ?? []).length;
  const changed = doc.base !== null && doc.base !== doc.text;

  return (
    <div className="reader">
      <div className="doc-head">
        <span className={`badge ${doc.kind === "station" ? "b-station" : "b-call"}`}>{doc.kind === "station" ? "station" : "skill"}</span>
        <h1>{doc.title}</h1>
        <span className="path">{doc.path}</span>
        {doc.base === null && <span className="badge b-new">新檔案</span>}
        {changed && <span className="badge b-chg">跟 {studio.snap.baseRef} 不同</span>}
      </div>
      <div className="doc-tools">
        <span className="muted">往下交接 {out} 個 · 被 {inc} 處呼叫</span>
        <button className="btn" onClick={() => bodyRef.current?.querySelectorAll<HTMLDetailsElement>("details.handoff").forEach((d) => { if (!d.parentElement?.closest("details.handoff")) d.open = true; })}>展開這一層</button>
        <button className="btn" onClick={() => bodyRef.current?.querySelectorAll<HTMLDetailsElement>("details.handoff").forEach((d) => (d.open = false))}>全部收合</button>
        <span className="muted hint">選取任何一段文字就能留評論</span>
      </div>
      {inc > 0 && (
        <div className="incoming">
          <span className="muted">誰會走到這裡：</span>
          {(studio.incoming.get(docKey) ?? []).map((h, k) => (
            <button key={k} className="chip" onClick={() => studio.openDoc(h.from, h.line)} title={h.sentence}>
              {studio.docs.get(h.from)?.title}:{h.line}{h.section ? ` → § ${h.section}` : ""}
            </button>
          ))}
        </div>
      )}
      <div ref={bodyRef} onMouseUp={onMouseUp}>
        <DocBody docKey={docKey} ancestors={[docKey]} top />
      </div>
      {float && (
        <button
          className="float-comment"
          style={{ left: float.x, top: Math.max(8, float.y - 40) }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onQuote(float.doc, float.quote);
            window.getSelection()?.removeAllRanges();
            setFloat(null);
          }}
        >
          評論這段
        </button>
      )}
    </div>
  );
}

export function Picker({ docKey, onPick }: { docKey: string; onPick: (k: string) => void }) {
  const studio = useStudio();
  return (
    <nav className="picker" aria-label="選擇 skill">
      {studio.snap.groups.map((g) => {
        const docs = studio.snap.docs.filter((d) => d.group === g);
        if (!docs.length) return null;
        return (
          <div key={g}>
            <div className="g">{g}</div>
            {docs.map((d) => {
              const notes = (studio.annotations.get(d.key) ?? []).length;
              const changed = d.base !== null && d.base !== d.text;
              const out = (studio.handoffs.get(d.key) ?? []).length;
              return (
                <button key={d.key} aria-current={d.key === docKey} onClick={() => onPick(d.key)}>
                  <span className="pk-name">{d.title}</span>
                  {out > 0 && <span className="pk-n" title="往下交接">{out}</span>}
                  {changed && <span className="pk-dot chg" title="跟比較基準不同" />}
                  {notes > 0 && <span className="pk-dot note" title={`${notes} 則評論`} />}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
