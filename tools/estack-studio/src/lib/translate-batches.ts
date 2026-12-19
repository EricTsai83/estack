import { readLimit, type TranslationLimit } from "./translation-limit.ts";

export interface Passage {
  start: number;
  end: number;
  column?: number;
  source: string;
  key: string;
}

interface Options {
  doc: string;
  language: string;
  batches: Passage[][];
  signal: AbortSignal;
  onBatch: (batch: Passage[], texts: string[]) => void;
  onWait: () => void;
}

async function requestBatch({ doc, language, signal }: Options, batch: Passage[]) {
  try {
    const response = await fetch("/api/translate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      body: JSON.stringify({ doc, language, passages: batch.map(({ start, end, column }) => ({ start, end, column })) }),
    });
    if (response.status === 429) return await readLimit(response);
    if (!response.ok) {
      if (response.status === 408) return "retry";
      if (response.status < 500) return "stop";
      const error = await response.json().catch(() => null);
      return error?.retryable === false ? "stop" : "retry";
    }
    const { translations } = await response.json();
    if (!Array.isArray(translations) || translations.length !== batch.length || batch.some((p, i) =>
      translations[i]?.source !== p.source || typeof translations[i]?.text !== "string" || !translations[i].text.trim())) {
      return "retry";
    }
    return translations.map(t => t.text as string);
  } catch {
    return "retry";
  }
}

function wait(ms: number, signal: AbortSignal) {
  if (signal.aborted) return;
  return new Promise<void>(resolve => {
    const timer = setTimeout(finish, ms);
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    signal.addEventListener("abort", finish, { once: true });
  });
}

const backoff = [2000, 5000, 10000, 20000, 30000];

// Keep one request in flight. Bound both retries of one difficult batch
// and consecutive failures across a long document during a service outage.
export async function translateBatches(options: Options): Promise<TranslationLimit | "unavailable" | undefined> {
  const { batches, signal, onBatch, onWait } = options;
  const queue = batches.map(batch => ({ batch, retries: 0 }));
  let failures = 0;
  let incomplete = false;
  while (queue.length && !signal.aborted) {
    const job = queue.shift()!;
    const result = await requestBatch(options, job.batch);
    if (signal.aborted) return;
    if (Array.isArray(result)) {
      onBatch(job.batch, result);
      failures = 0;
      continue;
    }
    if (result === "stop") return "unavailable";
    if (result !== "retry") return result;

    const delay = backoff[failures++];
    if (delay === undefined) return "unavailable";
    // Retry once in place, then give the rest of the document a turn.
    job.retries++;
    if (job.retries === 1) queue.unshift(job);
    else if (job.retries <= backoff.length) queue.push(job);
    else incomplete = true;
    if (queue.length) {
      onWait();
      await wait(delay, signal);
    }
  }
  return incomplete ? "unavailable" : undefined;
}
