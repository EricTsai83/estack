import { useEffect, useRef, useState } from "react";
import {
  client,
  combine,
  PartialListError,
  type Activity,
  type Issue,
  type Pull,
  type Repo,
  type State,
} from "./github";
import initial from "./initial.json";

type Value = Repo[] | Issue[] | Pull[] | Activity | State;
type Entry = { value?: Value; error?: string; updated?: number };
type Cache = Record<string, Entry>;
type Preferences = { focus: string[]; favorites: string[] };
export const starter = "nuxt";
const snapshots = new Map<string, Cache>([
  [
    starter,
    Object.fromEntries(
      Object.entries(initial).map(([key, value]) => [
        key,
        { value: value as Value, updated: Date.parse("2026-12-19T18:26:00Z") },
      ]),
    ),
  ],
]);
const preferences = new Map<string, Preferences>();
const storageKey = (user: string) => "reposcope:user:" + user;

function read(user: string): Preferences {
  const memory = preferences.get(user);
  if (memory) return memory;
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(user)) || "null");
    if (Array.isArray(data?.focus) && Array.isArray(data?.favorites))
      return data;
  } catch {
    /* Storage may be disabled. */
  }
  return {
    focus: user === starter ? ["cli", "module-builder", "nuxt.new"] : [],
    favorites: [],
  };
}

export function useDashboard(user: string, showChecks: boolean) {
  const [prefs, setPrefs] = useState(() => read(user));
  const [storageError, setStorageError] = useState(false);
  const [cache, setCache] = useState<Cache>(() => snapshots.get(user) ?? {});
  const [epoch, refresh] = useState(0);
  const [busy, setBusy] = useState(true);
  const session = useRef<ReturnType<typeof createSession> | null>(null);
  const repos = cache.repos?.value as Repo[] | undefined;
  const focused = prefs.focus
    .map((name) => repos?.find((r) => r.name === name))
    .filter((r): r is Repo => !!r);

  function toggle(kind: keyof Preferences, name: string) {
    const list = prefs[kind];
    const next = {
      ...prefs,
      [kind]: list.includes(name)
        ? list.filter((n) => n !== name)
        : [...list, name],
    };
    preferences.set(user, next);
    setPrefs(next);
    try {
      localStorage.setItem(storageKey(user), JSON.stringify(next));
    } catch {
      setStorageError(true);
    }
  }

  function createSession() {
    const controller = new AbortController();
    const api = client(controller.signal);
    const started = new Set<string>();
    const completed = new Set<string>();
    let pending = 0;
    function request(key: string, get: () => Promise<Value>) {
      if (started.has(key)) return;
      started.add(key);
      // Avoid charging the public quota twice when switching back to a
      // recently viewed account. Manual refresh always bypasses this.
      const previous = cache[key];
      if (
        !epoch &&
        previous?.updated &&
        !previous.error &&
        Date.now() - previous.updated < 300000
      ) {
        completed.add(key);
        if (!pending) setBusy(false);
        return;
      }
      pending++;
      setBusy(true);
      const finish = (entry: Entry) => {
        if (controller.signal.aborted) return;
        completed.add(key);
        setCache((prev) => ({
          ...prev,
          [key]: entry.error
            ? { ...entry, ...prev[key], error: entry.error }
            : entry,
        }));
        if (--pending === 0) setBusy(false);
      };
      get().then(
        (value) => finish({ value, updated: Date.now() }),
        (err) =>
          finish({
            value:
              err instanceof PartialListError
                ? (err.items as Value)
                : undefined,
            error: err.message || "Unable to reach GitHub.",
          }),
      );
    }
    return { controller, api, request, completed };
  }

  useEffect(() => {
    const current = createSession();
    session.current = current;
    current.request("repos", () => current.api.repos(user));
    return () => current.controller.abort();
  }, [user, epoch]);

  // Reconcile newly focused projects without restarting completed requests.
  useEffect(() => {
    snapshots.set(user, cache);
    const { api, request, completed } = session.current!;
    if (!completed.has("repos")) return;
    for (const repo of focused) {
      const key = repo.name + "/";
      for (const resource of [
        "issues",
        "pulls",
        "actions",
        "production",
      ] as const) {
        request(key + resource, () => api[resource](repo));
      }
    }
    if (showChecks) {
      for (const repo of focused) {
        const key = repo.name + "/";
        if (!completed.has(key + "pulls")) continue;
        for (const pr of (cache[key + "pulls"]?.value as Pull[]) ?? []) {
          const sha = pr.head.sha;
          request(key + sha + "/checks", () => api.checks(repo, sha));
          request(key + sha + "/statuses", () => api.statuses(repo, sha));
        }
      }
    }
  }, [user, cache, prefs, showChecks]);

  function details(repo: Repo) {
    const get = (key: string) => cache[repo.name + "/" + key];
    const errors = ["issues", "pulls", "actions", "production"].filter(
      (k) => get(k)?.error,
    );
    return {
      repo,
      errors,
      issues: get("issues")?.value as Issue[] | undefined,
      pulls: get("pulls")?.value as Pull[] | undefined,
      actions: get("actions")?.value as Activity | undefined,
      production: get("production")?.value as Activity | undefined,
      checks(sha: string) {
        const entries = [get(sha + "/checks"), get(sha + "/statuses")];
        const result = combine(entries.map((e) => e?.value as State));
        const error = entries.find((e) => e?.error)?.error;
        const incomplete = entries.some((e) => !e?.value);
        return {
          error,
          result:
            incomplete && result !== "Failed" && result !== "Pending"
              ? undefined
              : result,
        };
      },
    };
  }
  const projects = focused.map(details);
  const failures = Object.entries(cache).filter(([key, entry]) => {
    if (!entry.error) return false;
    const [name, sha, kind] = key.split("/");
    return (
      key === "repos" ||
      projects.some(
        (p) =>
          p.repo.name === name &&
          (!kind || (showChecks && p.pulls?.some((pr) => pr.head.sha === sha))),
      )
    );
  });
  return {
    repos,
    projects,
    prefs,
    toggle,
    storageError,
    failures,
    busy,
    updated: cache.repos?.updated,
    refresh: () => refresh((e) => e + 1),
  };
}
export type Dashboard = ReturnType<typeof useDashboard>;
export type Project = Dashboard["projects"][number];
