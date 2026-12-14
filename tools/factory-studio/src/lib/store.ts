import { useCallback, useEffect, useRef, useState } from "react";
import type { Annotation, Snapshot } from "../types.ts";

declare global {
  interface Window {
    __STUDIO_SNAPSHOT__?: Snapshot;
  }
}

/** A static export carries its snapshot inline and has no server to talk to. */
export const isStatic = typeof window !== "undefined" && Boolean(window.__STUDIO_SNAPSHOT__);

export function useSnapshot(baseRef: string) {
  const [snap, setSnap] = useState<Snapshot | null>(() => window.__STUDIO_SNAPSHOT__ ?? null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [lastFiles, setLastFiles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (files?: string[]) => {
      if (isStatic) return;
      try {
        const res = await fetch(`/api/snapshot?base=${encodeURIComponent(baseRef)}`);
        if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
        setSnap((await res.json()) as Snapshot);
        setUpdatedAt(new Date());
        if (files) setLastFiles(files);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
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
    hot.on("studio:changed", onChange);
    return () => hot.off("studio:changed", onChange);
  }, [load]);

  return { snap, updatedAt, lastFiles, error };
}

const LOCAL_KEY = "factory-studio-annotations";

export function useAnnotations() {
  const [items, setItems] = useState<Annotation[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    void (async () => {
      try {
        if (isStatic) setItems(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as Annotation[]);
        else setItems((await (await fetch("/api/annotations")).json()) as Annotation[]);
      } catch {
        /* start empty */
      }
      loaded.current = true;
    })();
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      if (isStatic) {
        try {
          localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
        } catch {
          /* storage unavailable */
        }
      } else {
        void fetch("/api/annotations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(items) }).catch(() => {});
      }
    }, 250);
    return () => clearTimeout(t);
  }, [items]);

  return [items, setItems] as const;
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
