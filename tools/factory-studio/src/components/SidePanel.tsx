import { useEffect, useRef, useState } from "react";
import { useStudio } from "../context.ts";
import { locate, parseBlocks, unitsOf } from "../lib/markdown.ts";
import type { Annotation, Issue } from "../types.ts";

interface Props {
  tab: "notes" | "issues";
  setTab: (t: "notes" | "issues") => void;
  pending: { doc: string; quote: string } | null;
  setPending: (p: { doc: string; quote: string } | null) => void;
  annotations: Annotation[];
  setAnnotations: (fn: (a: Annotation[]) => Annotation[]) => void;
  onPrompt: () => void;
  highlightIssue: number | null;
}

const newId = () => Math.random().toString(36).slice(2, 10);

export function SidePanel({ tab, setTab, pending, setPending, annotations, setAnnotations, onPrompt, highlightIssue }: Props) {
  const studio = useStudio();
  const stale = annotations.filter((a) => !(studio.annotations.get(a.doc) ?? []).find((r) => r.ann.id === a.id)?.unit);

  return (
    <aside className="panel">
      <div className="panel-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "notes"} onClick={() => setTab("notes")}>我的評論 <span className="count">{annotations.length}</span></button>
        <button role="tab" aria-selected={tab === "issues"} onClick={() => setTab("issues")}>Review 問題 <span className="count">{studio.snap.issues.length}</span></button>
      </div>
      {tab === "notes" ? (
        <div className="panel-body">
          {pending && (
            <Composer
              pending={pending}
              onCancel={() => setPending(null)}
              onSave={(comment) => {
                setAnnotations((list) => [...list, { id: newId(), doc: pending.doc, quote: pending.quote, comment, createdAt: new Date().toISOString() }]);
                setPending(null);
              }}
            />
          )}
          {!annotations.length && !pending && (
            <p className="muted small">在原文裡選取一段文字，按「評論這段」。評論會一直留著（存在 <code>tools/factory-studio/.studio/</code>），累積好了再一次產生 prompt。</p>
          )}
          {annotations.map((a) => (
            <NoteCard key={a.id} a={a} setAnnotations={setAnnotations} />
          ))}
          <div className="panel-foot">
            <button className="btn primary" disabled={!annotations.length} onClick={onPrompt}>產生 prompt（{annotations.length}）</button>
            {stale.length > 0 && (
              <button className="btn" onClick={() => setAnnotations((list) => list.filter((a) => !stale.includes(a)))}>
                清掉原文已改的 {stale.length} 則
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="panel-body">
          <p className="muted small">review 時整理出的問題，放在 <code>review/issues.json</code>。「加入評論」會把它變成一則評論，跟你的評論一起產生 prompt。</p>
          {studio.snap.issues.map((i) => (
            <IssueCard key={i.id} issue={i} highlight={highlightIssue === i.id} setAnnotations={setAnnotations} />
          ))}
        </div>
      )}
    </aside>
  );
}

function Composer({ pending, onSave, onCancel }: { pending: { doc: string; quote: string }; onSave: (c: string) => void; onCancel: () => void }) {
  const studio = useStudio();
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), [pending]);
  return (
    <div className="composer">
      <div className="note-doc">{studio.docs.get(pending.doc)?.path}</div>
      <blockquote>{pending.quote}</blockquote>
      <textarea
        ref={ref}
        value={text}
        placeholder="想怎麼改？為什麼？（⌘/Ctrl + Enter 儲存）"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSave(text);
          if (e.key === "Escape") onCancel();
        }}
      />
      <div className="row">
        <button className="btn primary" onClick={() => onSave(text)}>儲存評論</button>
        <button className="btn" onClick={onCancel}>取消</button>
      </div>
    </div>
  );
}

function NoteCard({ a, setAnnotations }: { a: Annotation; setAnnotations: Props["setAnnotations"] }) {
  const studio = useStudio();
  const doc = studio.docs.get(a.doc);
  const resolved = (studio.annotations.get(a.doc) ?? []).find((r) => r.ann.id === a.id);
  const line = resolved?.unit?.start;
  return (
    <div className={`note ${line ? "" : "stale"}`}>
      <div className="note-top">
        <button className="link mono" onClick={() => studio.openDoc(a.doc, line)}>{doc?.title ?? a.doc}{line ? `:${line}` : ""}</button>
        {line ? <span className="badge b-open">未處理</span> : <span className="badge b-done">原文已改</span>}
        <span className="sp" />
        <button className="link danger" onClick={() => setAnnotations((list) => list.filter((x) => x.id !== a.id))}>刪除</button>
      </div>
      <blockquote>{a.quote}</blockquote>
      <textarea
        value={a.comment}
        placeholder="評論"
        onChange={(e) => {
          const comment = e.target.value;
          setAnnotations((list) => list.map((x) => (x.id === a.id ? { ...x, comment } : x)));
        }}
      />
    </div>
  );
}

function IssueCard({ issue, highlight, setAnnotations }: { issue: Issue; highlight: boolean; setAnnotations: Props["setAnnotations"] }) {
  const studio = useStudio();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: "nearest" });
  }, [highlight]);
  const sev = { high: "高", mid: "中", low: "低" }[issue.sev];
  return (
    <div ref={ref} className={`issue ${issue.sev} ${highlight ? "hl" : ""}`}>
      <div className="issue-h">
        <span className={`ipill ${issue.sev}`}>{sev}</span>
        <b>#{issue.id} {issue.title}</b>
        {issue.status === "draft" && <span className="badge b-chg">修改稿在工作區</span>}
      </div>
      <p>{issue.body}</p>
      {issue.anchors.map((an, k) => {
        const doc = studio.docs.get(an.doc);
        const unit = doc ? locate(unitsOf(parseBlocks(doc.text)), an.quote) : null;
        return (
          <div key={k} className="anchor">
            <button className="link mono" disabled={!unit} onClick={() => unit && studio.openDoc(an.doc, unit.start)}>
              {doc?.title ?? an.doc}{unit ? `:${unit.start}` : "（原文已改）"}
            </button>
            <button
              className="link"
              disabled={!unit}
              onClick={() =>
                setAnnotations((list) => [
                  ...list,
                  { id: newId(), doc: an.doc, quote: an.quote, comment: `Review #${issue.id}「${issue.title}」：${issue.body}`, createdAt: new Date().toISOString() },
                ])
              }
            >
              加入評論
            </button>
          </div>
        );
      })}
    </div>
  );
}
