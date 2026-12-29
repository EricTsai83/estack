import { useCallback, useEffect, useRef, useState } from "react";
import type { Annotation, Snapshot } from "../types.ts";

declare global {
  interface Window {
    __STUDIO_SNAPSHOT__?: Snapshot;
  }
}

/** The hosted reader embeds its snapshot. Only the local editor serves /api/snapshot. */
export const isStatic = typeof window !== "undefined" && Boolean(window.__STUDIO_SNAPSHOT__);

export function useSnapshot(baseRef: string) {
  const [snap, setSnap] = useState<Snapshot | null>(() => window.__STUDIO_SNAPSHOT__ ?? null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [lastFiles, setLastFiles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(true);
  /** Only the newest request may update the page; an older one that answers late is dropped. */
  const seq = useRef(0);

  const load = useCallback(
    async (files?: string[]) => {
      if (isStatic) return;
      const mine = ++seq.current;
      setLoading(true);
      try {
        const res = await fetch(`/api/snapshot?base=${encodeURIComponent(baseRef)}`);
        if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
        const next = (await res.json()) as Snapshot;
        if (mine !== seq.current) return;
        setSnap(next);
        if (files) {
          setUpdatedAt(new Date());
          setLastFiles(files);
        }
        setError(null);
      } catch (err) {
        if (mine === seq.current) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [baseRef],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const onChange = (data: { files: string[] }) => void load(data.files);
    const down = () => setConnected(false);
    const up = () => {
      setConnected(true);
      void load();
    };
    hot.on("studio:changed", onChange);
    hot.on("vite:ws:disconnect", down);
    hot.on("vite:ws:connect", up);
    return () => {
      hot.off("studio:changed", onChange);
      hot.off("vite:ws:disconnect", down);
      hot.off("vite:ws:connect", up);
    };
  }, [load]);

  return { snap, updatedAt, lastFiles, error, loading, connected, retry: () => void load() };
}

const LOCAL_KEY = "estack-studio-annotations";
/** Where notes were kept before the rename; read once, until the first write moves them. */
const OLD_LOCAL_KEY = "factory-studio-annotations";

/**
 * loading → idle once read; saving → saved after each edit; error when a write fails (the edit stays
 * on the page and `retry` writes it again); load-error when the stored notes could not be read, in
 * which case nothing is written, so the file is never overwritten with a partial list.
 */
export type SaveState = "loading" | "idle" | "saving" | "saved" | "error" | "load-error";

/** The notes as stored, and a version that changes whenever any tab writes them. */
type Stored = { items: Annotation[]; version: string | null };

/** The hosted reader versions browser notes by hashing the stored text. */
const textVersion = (text: string) => {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return String(h >>> 0);
};

// Older bookmarks and notes use the former Factory file key. Keep quoted text
// and line hints so the reader can locate each passage in the shared skill.
export const currentDocKey = (key: string) => key.replace(/^station:/, "");
export const currentNotes = (notes: Annotation[]) =>
  notes.map(note => ({ ...note, doc: currentDocKey(note.doc) }));

async function readNotes(): Promise<Stored> {
  if (isStatic) {
    const text = localStorage.getItem(LOCAL_KEY) ?? localStorage.getItem(OLD_LOCAL_KEY) ?? "[]";
    return { items: currentNotes(JSON.parse(text)), version: textVersion(text) };
  }
  const res = await fetch("/api/annotations");
  if (!res.ok) throw new Error(String(res.status));
  return { items: currentNotes(await res.json()), version: res.headers.get("x-studio-version") };
}

/** Write `items` if the store still holds `version`; otherwise return what it holds now. */
async function writeNotes(items: Annotation[], version: string | null): Promise<{ version: string | null } | { conflict: Stored }> {
  if (isStatic) {
    const now = await readNotes();
    if (version !== null && now.version !== version) return { conflict: now };
    const text = JSON.stringify(items);
    localStorage.setItem(LOCAL_KEY, text);
    localStorage.removeItem(OLD_LOCAL_KEY);
    return { version: textVersion(text) };
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (version) headers["if-match"] = version;
  const res = await fetch("/api/annotations", { method: "POST", headers, body: JSON.stringify(items) });
  if (res.status === 409) {
    const now = (await res.json()) as { items: Annotation[]; version: string };
    return { conflict: { ...now, items: currentNotes(now.items) } };
  }
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json().catch(() => ({}))) as { version?: string };
  return { version: body.version ?? null };
}

/**
 * Three-way merge by note id: what this tab changed since `base` wins over the base, what the other tab
 * changed wins over the base, and when both changed the same note both texts are kept: this tab's in the
 * note, the other tab's as a new note of its own (counted in `clashes`).
 */
export function mergeNotes(base: Annotation[], mine: Annotation[], theirs: Annotation[]): { items: Annotation[]; clashes: number } {
  const same = (a?: Annotation, b?: Annotation) => JSON.stringify(a) === JSON.stringify(b);
  const byId = (l: Annotation[]) => new Map(l.map((a) => [a.id, a]));
  const b = byId(base), m = byId(mine), t = byId(theirs);
  let clashes = 0;
  const out: Annotation[] = [];
  for (const a of theirs) {
    const was = b.get(a.id), here = m.get(a.id);
    if (!here) {
      // Deleted here: stays deleted unless the other tab changed it meanwhile.
      if (was && same(was, a)) continue;
      out.push(a);
      continue;
    }
    if (same(here, was)) out.push(a);
    else if (same(a, was) || same(a, here)) out.push(here);
    else {
      // Both tabs changed this note: keep this tab's text, and the other tab's as a note of its own.
      clashes++;
      // A fresh id every time: a second clash on the same note must not collide with the first copy.
      let id: string;
      do id = `${a.id}-other-${Math.random().toString(36).slice(2, 7)}`;
      while (b.has(id) || m.has(id) || t.has(id));
      out.push(here, { ...a, id, comment: `(Other tab's version) ${a.comment}` });
    }
  }
  for (const a of mine) {
    if (t.has(a.id)) continue;
    const was = b.get(a.id);
    // Added here: keep. Deleted there but edited here: keep this tab's text.
    if (!was || !same(a, was)) out.push(a);
  }
  return { items: out, clashes };
}

export function useAnnotations() {
  const [items, setItems] = useState<Annotation[]>([]);
  const [state, setState] = useState<SaveState>("loading");
  const latest = useRef<Annotation[]>([]);
  latest.current = items;
  /** What the store held when this tab last read or wrote it, and that version. */
  const base = useRef<Annotation[]>([]);
  const version = useRef<string | null>(null);
  /** Set when another tab's changes were merged in; the page says so. */
  const [merged, setMerged] = useState<{ text: string; nonce: number } | null>(null);
  // Every edit bumps `edits`; `saved` is the edit count the file is known to hold. Writes run one at
  // a time and each acknowledges only the revision it carried, so a late success never hides a newer
  // edit and a failure is never reported as saved.
  const edits = useRef(0);
  const saved = useRef(0);
  const writing = useRef(false);
  const readable = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Saved is a moment, not a state to keep on screen.
  useEffect(() => {
    if (state !== "saved") return;
    const t = setTimeout(() => setState((s) => (s === "saved" ? "idle" : s)), 2000);
    return () => clearTimeout(t);
  }, [state]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!readable.current || writing.current || edits.current === saved.current) return;
    writing.current = true;
    setState("saving");
    const rev = edits.current;
    const sent = latest.current;
    let ok = true;
    try {
      const r = await writeNotes(sent, version.current);
      if ("conflict" in r) {
        // Another tab wrote first: merge its notes with this tab's edits, then write the result.
        const { items: next, clashes } = mergeNotes(base.current, latest.current, r.conflict.items);
        base.current = r.conflict.items;
        version.current = r.conflict.version;
        edits.current++;
        latest.current = next;
        setItems(next);
        setMerged({
          text: clashes
            ? `Another tab also changed notes; merged. ${clashes} changed on both sides; both versions are kept (the other marked "Other tab's version").`
            : "Another tab also changed notes; merged without overwriting either side.",
          nonce: Date.now(),
        });
        writing.current = false;
        void flush();
        return;
      }
      base.current = sent;
      version.current = r.version;
      saved.current = Math.max(saved.current, rev);
    } catch {
      ok = false;
    }
    writing.current = false;
    if (!ok) setState("error");
    else if (edits.current !== saved.current) void flush();
    else setState("saved");
  }, []);

  const loads = useRef(0);
  const load = useCallback(async () => {
    // Only the newest read counts, and never once a save has landed since it started: an older answer
    // would put back text that is already replaced.
    const seq = ++loads.current;
    const atVersion = version.current;
    const atSaved = saved.current;
    setState("loading");
    try {
      const { items: stored, version: v } = await readNotes();
      if (seq !== loads.current || version.current !== atVersion || saved.current !== atSaved) return;
      readable.current = true;
      base.current = stored;
      version.current = v;
      // Keep anything added while the stored list could not be read.
      setItems((local) => [...stored, ...local.filter((a) => !stored.some((s) => s.id === a.id))]);
      setState("idle");
      if (edits.current !== saved.current) timer.current = setTimeout(() => void flush(), 0);
    } catch {
      if (seq === loads.current && !readable.current) setState("load-error");
    }
  }, [flush]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (edits.current === saved.current || !readable.current) return;
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 250);
  }, [items, flush]);

  // Coming back to this tab: pick up what another tab saved, when nothing here is waiting to be written.
  const refreshes = useRef(0);
  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== "visible" || !readable.current || writing.current || edits.current !== saved.current) return;
      // Anything that happens while the read is out (an edit, a save, a newer read) makes its answer stale.
      const seq = ++refreshes.current;
      const atEdit = edits.current;
      const atVersion = version.current;
      try {
        const now = await readNotes();
        if (seq !== refreshes.current || writing.current || edits.current !== atEdit || version.current !== atVersion) return;
        if (now.version === version.current) return;
        const had = document.activeElement;
        base.current = now.items;
        version.current = now.version;
        setItems(now.items);
        setMerged({ text: "Loaded notes saved in another tab.", nonce: Date.now() });
        // The note being edited may have been deleted there: keep focus on the page's controls.
        requestAnimationFrame(() => {
          if (had && !had.isConnected) document.querySelector<HTMLElement>(".panel [role=tab][aria-selected=true]")?.focus();
        });
      } catch {
        /* the next save reports any problem */
      }
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (edits.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const update = useCallback((fn: (a: Annotation[]) => Annotation[]) => {
    edits.current++;
    setItems(fn);
  }, []);

  const retry = useCallback(() => {
    if (!readable.current) void load();
    else void flush();
  }, [load, flush]);

  return { items, update, state, retry, merged };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}
