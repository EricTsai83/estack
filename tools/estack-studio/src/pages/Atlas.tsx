import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  FileText,
  List,
  ListTree,
  Network,
  Search,
  X,
} from "lucide-react";
import { useStudio } from "../context.ts";
import { indexSkills, searchSkills } from "../lib/search.ts";
import { kindLabel } from "../lib/handoffs.ts";
import { parseBlocks, plain, sectionRange } from "../lib/markdown.ts";
import type { DocEntry, Handoff } from "../types.ts";
import { SkillIcon } from "./Navigation.tsx";

const tones: Record<string, string> = {
  "fix-bugs-or-build-features": "blue",
  "prove-it": "green",
  "review-loop": "purple",
  council: "rose",
  "file-pr": "sky",
  "babysit-pr": "gold",
  recap: "mint",
  ship: "orange",
  explain: "purple",
  "adversarial-review": "rose",
  "setup-pr-template-and-ci": "mint",
  "leaving-pr-comments": "purple",
  "diagnose-locally": "rose",
  prototype: "gold",
  statechart: "sky",
};
function Emblem({ name }: { name: string }) {
  return (
    <span className="emblem" data-tone={tones[name] ?? "blue"}>
      <SkillIcon name={name} size={22} />
    </span>
  );
}

interface Connection {
  key: string;
  incoming: boolean;
  calls: Handoff[];
}

// A skill may appear on both sides of the map, or be called under several different conditions.
function groupConnections(calls: Handoff[], incoming: boolean) {
  const groups = new Map<string, Connection>();
  for (const call of calls) {
    const key = incoming ? call.from : call.target;
    if (!groups.has(key)) groups.set(key, { key, incoming, calls: [] });
    groups.get(key)!.calls.push(call);
  }
  return [...groups.values()];
}

function CallDetail({ connection, close, onPreview }: { connection: Connection; close: () => void; onPreview: (h: Handoff) => void }) {
  const studio = useStudio();
  const [index, select] = useState(0);
  const { calls, key, incoming } = connection;
  const call = calls[Math.min(index, calls.length - 1)];
  const target = studio.docs.get(key);
  if (!target) return null;
  const line = !incoming && call.section ? sectionRange(parseBlocks(target.text), call.section)?.[0] : undefined;
  return (
    <div className="call-detail">
      <div className="call-context">
        <div className="call-label">
          {studio.docs.get(call.from)?.title} <ArrowRight size={14} /> {studio.docs.get(call.target)?.title}
          <span>{kindLabel(call.kind)}</span>
          {calls.length > 1 && (
            <div className="call-lines">
              {calls.map((h, i) => (
                <button key={i} aria-pressed={h === call} onClick={() => select(i)}>
                  L{h.line}
                </button>
              ))}
            </div>
          )}
        </div>
        <p lang="en" aria-live="polite">
          {call.sentence}
        </p>
      </div>
      <div className="call-actions">
        <button className="btn" onClick={() => studio.openDoc(call.from, call.line)}>
          <FileText size={14} />
          Source · L{call.line}
        </button>
        {!incoming && (
          <button className="btn" aria-haspopup="dialog" onClick={() => onPreview(call)}>
            Preview
          </button>
        )}
        <button className="btn primary" onClick={() => studio.openDoc(key, line)}>
          Open {target.title}
          {call.section && !incoming && " § " + call.section} <ArrowUpRight size={15} />
        </button>
      </div>
      <button className="icon-btn" aria-label="Close preview" onClick={close}>
        <X />
      </button>
    </div>
  );
}

export function AtlasMap({ doc, onPreview }: { doc: DocEntry; onPreview: (h: Handoff) => void }) {
  const studio = useStudio();
  const [list, setList] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [previews, setPreviews] = useState<Record<string, string | undefined>>({});
  const selected = previews[doc.key];
  const select = (key?: string) => setPreviews((previous) => ({ ...previous, [doc.key]: key }));
  const graph = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const inbound = groupConnections(studio.incoming.get(doc.key) ?? [], true);
  const outbound = groupConnections(studio.handoffs.get(doc.key) ?? [], false);
  const id = (edge: Connection) => (edge.incoming ? "from:" : "to:") + edge.key;
  const active = [...inbound, ...outbound].find((edge) => id(edge) === selected);
  const populated = inbound.length + outbound.length > 0;
  const count = Math.max(inbound.length, outbound.length, 1);

  useLayoutEffect(() => {
    const el = graph.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [doc.key, collapsed, list, count]);

  useEffect(() => {
    if (!selected || !detail.current || !graph.current?.contains(document.activeElement)) return;
    const rect = detail.current.getBoundingClientRect();
    if (rect.bottom > innerHeight - 60) detail.current.scrollIntoView({ block: "nearest" });
  }, [selected, doc.key]);

  const row = (edges: Connection[], incoming: boolean) => {
    if (!edges.length) return null;
    return (
      <div className={incoming ? "map-in" : "map-out"}>
        <div className="direction">{incoming ? "Called by" : "Hands off to"}</div>
        {edges.map((edge, i) => {
          const name = studio.docs.get(edge.key)?.title ?? edge.key;
          const delta = (edges.length - 1) / 2 - i;
          return (
            <button
              key={edge.key}
              className="map-node"
              aria-pressed={active === edge}
              aria-label={incoming ? `${name} calls ${doc.title}` : `${doc.title} hands off to ${name}`}
              onClick={() => select(active === edge ? undefined : id(edge))}
            >
              <svg className="connector" aria-hidden viewBox="0 0 100 60" preserveAspectRatio="none">
                <path d={`M${50 + delta * 100} 0 C${50 + delta * 100} 31 50 19 50 60`} />
              </svg>
              <Emblem name={name} />
              <span className="node-title">{name}</span>
              {edge.calls.length > 1 && <span className="multiplicity">×{edge.calls.length}</span>}
              <span className="node-line">L{edge.calls[0].line}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <section
      className="atlas-map"
      aria-label="Skill map"
      onKeyDown={(e) => {
        if (e.key === "Escape" && active) {
          detail.current?.parentElement?.querySelector<HTMLButtonElement>(".map-node[aria-pressed=true]")?.focus();
          select(undefined);
        }
      }}
    >
      <div className="map-bar">
        <button className="map-label" aria-expanded={!collapsed} onClick={() => collapse(!collapsed)}>
          <Network size={17} />
          Skill map
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
        {!collapsed && populated && (
          <div className="map-mode">
            <button aria-pressed={!list} onClick={() => setList(false)}>
              <Network size={14} />
              Map
            </button>
            <button aria-pressed={list} onClick={() => setList(true)}>
              <List size={15} />
              List
            </button>
          </div>
        )}
        {collapsed && (
          <small>
            {doc.title} · {`${inbound.length} in · ${outbound.length} out`}
          </small>
        )}
      </div>
      {!collapsed &&
        (populated ? (
          <>
            <div className={list ? "map-scroll as-list" : "map-scroll"} ref={graph}>
              <div className={count > 7 ? "map-tree dense" : "map-tree"} style={{ "--nodes": count } as CSSProperties}>
                {row(inbound, true)}
                <div className="map-center">
                  <Emblem name={doc.title} />
                  <strong>{doc.title}</strong>
                </div>
                {row(outbound, false)}
              </div>
            </div>
            {active && (
              <div ref={detail}>
                <CallDetail onPreview={onPreview} connection={active} key={selected} close={() => select(undefined)} />
              </div>
            )}
          </>
        ) : (
          <p className="map-empty">No direct handoffs for this document.</p>
        ))}
    </section>
  );
}

function sectionsOf(doc: DocEntry) {
  return parseBlocks(doc.text).flatMap((b) =>
    b.type === "h" && b.level <= 2 ? [{ line: b.start, label: b.level === 1 ? "Overview" : plain(b.text) }] : [],
  );
}

function backToMap() {
  window.scrollTo({ top: 0 });
  document.querySelector<HTMLButtonElement>(".map-label")?.focus({ preventScroll: true });
}

export function SectionSelect({ doc }: { doc: DocEntry }) {
  const studio = useStudio();
  return (
    <select
      aria-label="Jump to section"
      value=""
      onChange={(e) => {
        if (e.target.value === "map") backToMap();
        else studio.openDoc(doc.key, Number(e.target.value));
      }}
    >
      <option disabled value="">
        Sections
      </option>
      <option value="map">Back to map</option>
      {sectionsOf(doc).map(({ line, label }) => (
        <option key={line} value={line}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function AtlasIndex({ doc }: { doc: DocEntry }) {
  const studio = useStudio();
  const [current, setCurrent] = useState<number>();
  const [deep, setDeep] = useState(false);
  const headings = sectionsOf(doc);
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>(".doc-body :is(h2,h3)[data-top]")];
    const update = () => {
      const end = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 40;
      const heading = end ? sections.at(-1) : (sections.findLast((h) => h.getBoundingClientRect().top <= top) ?? sections[0]);
      setCurrent(Number(heading?.dataset.start));
      setDeep(scrollY > 350);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [doc]);
  return (
    <aside className="atlas-index">
      <div className="index-heading">
        <ListTree size={15} />
        On this page
      </div>
      <nav>
        {headings.map(({ line, label }) => (
          <button key={line} aria-current={current === line ? "location" : undefined} onClick={() => studio.openDoc(doc.key, line)}>
            {label}
          </button>
        ))}
      </nav>
      {deep && (
        <button className="to-map" onClick={backToMap}>
          <ArrowUp size={14} />
          Back to map
        </button>
      )}
    </aside>
  );
}

const RESULT_PAGE = 60;

export function AtlasSearch() {
  const studio = useStudio();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(false);
  const [cursor, setCursor] = useState(0);
  const label = "Search skills and passages";
  const [limit, setLimit] = useState(RESULT_PAGE);
  const index = useMemo(() => indexSkills(studio.snap.docs), [studio.snap.docs]);
  const needle = query.trim().toLowerCase();
  const results = useMemo(() => (visible ? searchSkills(index, needle) : []), [index, needle, visible]);
  const selected = Math.min(cursor, Math.max(0, results.length - 1));
  const mark = (text: string) => {
    const i = text.toLowerCase().indexOf(needle);
    return !needle || i < 0 ? (
      text
    ) : (
      <>
        {text.slice(0, i)}
        <mark>{text.slice(i, i + needle.length)}</mark>
        {text.slice(i + needle.length)}
      </>
    );
  };
  const open = () => {
    setLimit(RESULT_PAGE);
    setQuery("");
    setCursor(0);
    setVisible(true);
    dialog.current?.showModal();
  };
  const jump = (i: number) => {
    const hit = results[i];
    if (!hit) return;
    dialog.current?.close();
    studio.openDoc(hit.doc.key, hit.line);
  };
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") ||
        (e.key === "/" && !(e.target instanceof Element && e.target.closest("textarea,input,select,[contenteditable]")))
      ) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    dialog.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [selected, query, visible]);
  return (
    <>
      <button className="atlas-search" title={label} aria-label={label} onClick={open}>
        <Search size={16} />
        <span>Search…</span>
        <kbd>{navigator.platform.includes("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
      </button>
      <dialog
        className="finder"
        onClose={() => setVisible(false)}
        aria-label={label}
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <label>
            <Search size={18} />
            <input
              placeholder={label}
              aria-label={label}
              autoFocus
              value={query}
              onChange={(e) => {
                setLimit(RESULT_PAGE);
                setQuery(e.target.value);
                setCursor(0);
              }}
              role="combobox"
              aria-expanded="true"
              aria-controls="hits"
              aria-activedescendant={results[selected] ? `hit-${selected}` : undefined}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !results.length) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  jump(selected);
                }
                if (["ArrowDown", "ArrowUp"].includes(e.key)) {
                  e.preventDefault();
                  setCursor((selected + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
                }
              }}
            />
            <button className="icon-btn" onClick={() => dialog.current?.close()} aria-label="Close">
              <X />
            </button>
          </label>
          <div
            id="hits"
            role="listbox"
            aria-label="Search results"
            onScroll={(e) => {
              const list = e.currentTarget;
              if (list.scrollTop + list.clientHeight >= list.scrollHeight - 160 && limit < results.length) setLimit(limit + RESULT_PAGE);
            }}
          >
            {results.slice(0, Math.max(limit, selected + 1)).map(({ doc, line, text }, i) => (
              <button
                role="option"
                aria-posinset={i + 1}
                aria-setsize={results.length}
                aria-selected={i === selected}
                key={doc.key + ":" + line}
                id={`hit-${i}`}
                tabIndex={-1}
                onClick={() => jump(i)}
              >
                <SkillIcon name={doc.title} />
                <span>
                  <strong>
                    {mark(doc.title)}
                    {line && doc.generated && " · Generated"}
                    {line && " · L" + line}
                  </strong>
                  <small>{line ? mark(text) : text}</small>
                </span>
                {selected === i && <CornerDownLeft size={16} />}
              </button>
            ))}
            {!results.length && <p>No results. Try a different term.</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}
