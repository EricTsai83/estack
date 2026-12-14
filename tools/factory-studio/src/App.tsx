import { useCallback, useEffect, useMemo, useState } from "react";
import { Changes } from "./components/Changes.tsx";
import { Flow } from "./components/Flow.tsx";
import { Outline } from "./components/Outline.tsx";
import { PromptDialog } from "./components/PromptDialog.tsx";
import { Picker, Reader } from "./components/Reader.tsx";
import { SidePanel } from "./components/SidePanel.tsx";
import { StudioContext, type ResolvedAnnotation, type Studio } from "./context.ts";
import { extractHandoffs } from "./lib/handoffs.ts";
import { locate, parseBlocks, unitsOf } from "./lib/markdown.ts";
import { buildPrompt } from "./lib/prompt.ts";
import { isStatic, useAnnotations, useSnapshot } from "./lib/store.ts";
import type { Handoff } from "./types.ts";

type View = "read" | "outline" | "flow" | "changes";
const VIEWS: { id: View; label: string }[] = [
  { id: "read", label: "原文" },
  { id: "outline", label: "呼叫大綱" },
  { id: "flow", label: "情境流程" },
  { id: "changes", label: "變更" },
];

function remember<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  let initial = fallback;
  try {
    initial = (localStorage.getItem(key) as T) || fallback;
  } catch {
    /* storage unavailable */
  }
  const [v, setV] = useState<T>(initial);
  const set = (next: T) => {
    setV(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      /* storage unavailable */
    }
  };
  return [v, set];
}

export function App() {
  const [view, setView] = remember<View>("fs-view", "read");
  const [docKey, setDocKey] = remember<string>("fs-doc", "ship");
  const [baseInput, setBaseInput] = useState("main");
  const [baseRef, setBaseRef] = useState("main");
  const { snap, updatedAt, lastFiles, error } = useSnapshot(baseRef);
  const [annotations, setAnnotations] = useAnnotations();
  const [focus, setFocus] = useState<{ doc: string; line?: number; nonce: number } | null>(null);
  const [pending, setPending] = useState<{ doc: string; quote: string } | null>(null);
  const [tab, setTab] = useState<"notes" | "issues">("notes");
  const [issueHi, setIssueHi] = useState<number | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    if (!updatedAt || !lastFiles.length) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 1800);
    return () => clearTimeout(t);
  }, [updatedAt, lastFiles]);

  const openDoc = useCallback(
    (doc: string, line?: number) => {
      setView("read");
      setDocKey(doc);
      setFocus({ doc, line, nonce: Date.now() });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const studio = useMemo<Studio | null>(() => {
    if (!snap) return null;
    const docs = new Map(snap.docs.map((d) => [d.key, d]));
    const handoffs = extractHandoffs(snap.docs, "text");
    const baseHandoffs = extractHandoffs(snap.docs, "base");
    const incoming = new Map<string, Handoff[]>();
    for (const list of handoffs.values()) for (const h of list) incoming.set(h.target, [...(incoming.get(h.target) ?? []), h]);
    const resolved = new Map<string, ResolvedAnnotation[]>();
    for (const ann of annotations) {
      const d = docs.get(ann.doc);
      const unit = d ? locate(unitsOf(parseBlocks(d.text)), ann.quote) : null;
      resolved.set(ann.doc, [...(resolved.get(ann.doc) ?? []), { ann, unit }]);
    }
    return { snap, docs, handoffs, baseHandoffs, incoming, annotations: resolved, openDoc };
  }, [snap, annotations, openDoc]);

  if (!studio) {
    return <div className="boot">{error ? `讀取失敗：${error}` : "讀取 skill 中…"}</div>;
  }
  const doc = studio.docs.has(docKey) ? docKey : studio.snap.docs[0]?.key ?? "";
  const changedCount = studio.snap.docs.filter((d) => d.base !== d.text).length;

  return (
    <StudioContext.Provider value={studio}>
      <header className="top">
        <div className="brand">Factory Studio</div>
        <span className="chip mono" title="目前分支">{studio.snap.branch}</span>
        {!isStatic ? (
          <form
            className="base"
            onSubmit={(e) => {
              e.preventDefault();
              setBaseRef(baseInput.trim() || "main");
            }}
          >
            <label htmlFor="base">比較基準</label>
            <input id="base" className="mono" value={baseInput} onChange={(e) => setBaseInput(e.target.value)} />
          </form>
        ) : (
          <span className="muted small">比較基準 {studio.snap.baseRef}</span>
        )}
        <nav className="views" role="tablist">
          {VIEWS.map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}>
              {v.label}
              {v.id === "changes" && changedCount > 0 && <span className="count">{changedCount}</span>}
            </button>
          ))}
        </nav>
        <span className="sp" />
        <span className={`live ${error ? "err" : ""} ${pulse ? "pulse" : ""}`} title={lastFiles.join("\n")}>
          <i />
          {isStatic
            ? `靜態快照 · ${new Date(studio.snap.generatedAt).toLocaleString("zh-TW", { hour12: false })}`
            : error
              ? "連線中斷"
              : pulse
                ? `已更新：${lastFiles.map((f) => f.split("/").slice(-2).join("/")).join("、")}`
                : "即時同步中"}
        </span>
      </header>
      <div className={`layout view-${view}`}>
        {view === "read" && <Picker docKey={doc} onPick={(k) => openDoc(k)} />}
        <main className="content">
          {view === "read" && <Reader docKey={doc} focus={focus} onQuote={(d, q) => { setPending({ doc: d, quote: q }); setTab("notes"); }} />}
          {view === "outline" && <Outline />}
          {view === "flow" && <Flow onIssue={(id) => { setTab("issues"); setIssueHi(id); }} />}
          {view === "changes" && <Changes />}
        </main>
        <SidePanel
          tab={tab}
          setTab={setTab}
          pending={pending}
          setPending={setPending}
          annotations={annotations}
          setAnnotations={setAnnotations}
          highlightIssue={issueHi}
          onPrompt={() => setPrompt(buildPrompt({ annotations, docs: studio.docs, handoffs: studio.handoffs, evals: studio.snap.evals }))}
        />
      </div>
      {prompt !== null && <PromptDialog prompt={prompt} onClose={() => setPrompt(null)} />}
    </StudioContext.Provider>
  );
}
