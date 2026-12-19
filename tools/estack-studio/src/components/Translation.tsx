import { useCallback, useEffect, useMemo, useState } from "react";
import { limitKey, savedLimit, readLimit, type TranslationLimit } from "../lib/translation-limit.ts";
import { translateBatches, type Passage } from "../lib/translate-batches.ts";
import config from "../lib/translation-config.json";
import { parseBlocks } from "../lib/markdown.ts";

export const languages = config.languages;

export function preferredLanguage(): keyof typeof languages {
  for (const locale of navigator.languages) {
    if (Object.hasOwn(languages, locale)) return locale as keyof typeof languages;
    const base = locale.split("-")[0];
    if (base === "zh") return /TW|HK|MO|Hant/i.test(locale) ? "zh-TW" : "zh-CN";
    if (base === "pt") return "pt-BR";
    if (Object.hasOwn(languages, base)) return base as keyof typeof languages;
  }
  return "zh-TW";
}

const memory = new Map<string, string>();
// Keep interactive requests short while allowing older readers to use the larger API limits.
const readerBatchSize = 10;
const readerBatchChars = 3000;

function translationPlan(doc: string, text: string, language: string) {
  const keys = new Map<string, string>();
  const cached = new Map<string, string>();
  const missing = new Map<string, Passage>();
  const lines = text.split("\n");

  function add(english: string, start: number, end: number, column?: number) {
    if (!/[a-z]/i.test(english.replace(/`[^`]*`/g, ""))) return;
    const source = lines.slice(start - 1, end).join("\n").trim();
    const key = JSON.stringify(["studio-translation-v1", config.model, language, doc, column, source]);
    keys.set(passageId(start, column), key);
    if (cached.has(key) || missing.has(key)) return;
    let saved = memory.get(key);
    try { saved ??= localStorage.getItem(key) ?? undefined; } catch { /* memory-only browsing */ }
    if (saved) cached.set(key, saved);
    else missing.set(key, { start, end, column, source, key });
  }

  for (const block of parseBlocks(text)) {
    switch (block.type) {
      case "front":
        for (const [field, value] of block.fields) if (field === "description") add(value, block.start, block.end);
        break;
      case "list":
        for (const item of block.items) add(item.text, item.line, item.endLine);
        break;
      case "table":
        for (const row of block.rows) row.cells.forEach((cell, column) => add(cell, row.line, row.line, column));
        break;
      case "h": case "quote": case "p": add(block.text, block.start, block.end); break;
    }
  }
  const batches: Passage[][] = [];
  let size = 0;
  for (const item of missing.values()) {
    let batch = batches.at(-1);
    if (!batch || batch.length >= readerBatchSize || size + item.source.length > readerBatchChars) {
      batch = [];
      batches.push(batch);
      size = 0;
    }
    batch.push(item);
    size += item.source.length;
  }
  return { keys, cached, batches, total: cached.size + missing.size };
}

function passageId(start: number, column?: number) {
  return `${start}/${column ?? ""}`;
}

type Plan = ReturnType<typeof translationPlan>;

function useTranslationLimit(enabled: boolean) {
  const [limit, setLimit] = useState(() => enabled ? savedLimit() : undefined);
  // A slower status response must not shorten a newer cooldown.
  const block = useCallback((next?: TranslationLimit) => {
    if (next) setLimit(current => current && current.retryAt >= next.retryAt ? current : next);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    function onStorage(e: StorageEvent) {
      if (e.key === limitKey) block(savedLimit());
    }
    window.addEventListener("storage", onStorage);
    const controller = new AbortController();
    const saved = savedLimit();
    if (saved) block(saved);
    else {
      // Check the site's shared cooldown without making a Gemini request.
      void fetch("/api/translate", { signal: controller.signal })
        .then(readLimit)
        .then(value => { if (!controller.signal.aborted) block(value); })
        .catch(() => { /* POST also enforces the limit. */ });
    }
    return () => {
      controller.abort();
      window.removeEventListener("storage", onStorage);
    };
  }, [enabled, block]);

  useEffect(() => {
    if (!limit) return;
    try { localStorage.setItem(limitKey, JSON.stringify(limit)); } catch { /* memory only */ }
    const timer = setTimeout(() => setLimit(undefined), Math.max(0, limit.retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [limit]);
  return { limit, block };
}

export function useTranslation(doc: string, text: string, language: string, active: boolean, enabled: boolean) {
  const { limit, block } = useTranslationLimit(enabled);
  const [attempt, setAttempt] = useState(0);
  // During a cooldown readers can still open translations already saved on this device.
  const needPlan = active || !!limit;
  const plan = useMemo(() => needPlan ? translationPlan(doc, text, language) : null, [doc, text, language, attempt, needPlan]);
  const [progress, setProgress] = useState<{ plan: Plan; values: Map<string, string>; waiting?: boolean; failure?: boolean }>();
  const [pausedPlan, setPausedPlan] = useState<Plan>();
  useEffect(() => {
    if (!active || !plan?.batches.length) return;
    if (limit) {
      setPausedPlan(plan);
      return;
    }
    if (pausedPlan === plan) return;
    const controller = new AbortController();
    const values = new Map(plan.cached);
    const { signal } = controller;
    void translateBatches({
      doc, language, batches: plan.batches, signal,
      onBatch(batch, texts) {
        batch.forEach(({ key }, i) => {
          values.set(key, texts[i]);
          memory.set(key, texts[i]);
          try { localStorage.setItem(key, texts[i]); } catch { /* retain the in-memory copy */ }
        });
        setProgress({ plan, values: new Map(values) });
      },
      onWait() {
        setProgress({ plan, values: new Map(values), waiting: true });
      },
    }).then(result => {
      if (signal.aborted || !result) return;
      if (result === "unavailable") setProgress({ plan, values, failure: true });
      else block(result);
    });
    return () => controller.abort();
  }, [plan, doc, language, active, limit, pausedPlan, block]);

  const current = progress?.plan === plan ? progress : undefined;
  const values = current?.values ?? plan?.cached;
  return {
    language,
    lookup(start: number, column?: number) { return values?.get(plan?.keys.get(passageId(start, column)) ?? ""); },
    limit,
    completed: values?.size ?? 0,
    total: plan?.total ?? 0,
    waiting: current?.waiting,
    failure: current?.failure || (pausedPlan === plan && (values?.size ?? 0) < (plan?.total ?? 0)),
    retry: () => setAttempt(n => n + 1),
  };
}
