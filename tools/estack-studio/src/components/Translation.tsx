import { useEffect, useMemo, useState } from "react";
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

interface Passage {
  start: number;
  end: number;
  column?: number;
  source: string;
  key: string;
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

type Failure = "quota" | "unavailable";
type Plan = ReturnType<typeof translationPlan>;

export function useTranslation(doc: string, text: string, language: string) {
  const [attempt, setAttempt] = useState(0);
  const plan = useMemo(() => language ? translationPlan(doc, text, language) : null, [doc, text, language, attempt]);
  const [progress, setProgress] = useState<{ plan: Plan; values: Map<string, string>; failure?: Failure }>();
  useEffect(() => {
    if (!plan?.batches.length) return;
    const controller = new AbortController();
    const values = new Map(plan.cached);
    async function run(active: Plan) {
      let failure: Failure = "unavailable";
      try {
        for (const batch of active.batches) {
          const response = await fetch("/api/translate", {
            method: "POST", headers: { "Content-Type": "application/json" },
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
            body: JSON.stringify({ doc, language, passages: batch.map(({ start, end, column }) => ({ start, end, column })) }),
          });
          if (response.status === 429) failure = "quota";
          if (!response.ok) throw new Error();
          const { translations } = await response.json();
          if (controller.signal.aborted) return;
          if (!Array.isArray(translations) || translations.length !== batch.length || batch.some((p, i) =>
            translations[i]?.source !== p.source || typeof translations[i]?.text !== "string" || !translations[i].text.trim())) {
            throw new Error();
          }
          batch.forEach(({ key }, i) => {
            const translated = translations[i].text;
            values.set(key, translated);
            memory.set(key, translated);
            try { localStorage.setItem(key, translated); } catch { /* retain the in-memory copy */ }
          });
          setProgress({ plan: active, values: new Map(values) });
        }
      } catch {
        if (!controller.signal.aborted) setProgress({ plan: active, values, failure });
      }
    }
    void run(plan);
    return () => controller.abort();
  }, [plan, doc, language]);

  const current = progress?.plan === plan ? progress : undefined;
  const values = current?.values ?? plan?.cached;
  return {
    language,
    lookup(start: number, column?: number) { return values?.get(plan?.keys.get(passageId(start, column)) ?? ""); },
    loading: !!plan && !current?.failure && (values?.size ?? 0) < plan.total,
    failure: current?.failure,
    retry: () => setAttempt(n => n + 1),
  };
}
