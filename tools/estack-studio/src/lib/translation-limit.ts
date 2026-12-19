import config from "./translation-config.json" with { type: "json" };

export interface TranslationLimit {
  kind: "rate" | "daily";
  retryAt: number;
}

export const limitKey = `studio-translation-limit:${config.model}`;

function activeLimit(value: unknown): TranslationLimit | undefined {
  const limit = value as TranslationLimit | undefined;
  if (limit && (limit.kind === "rate" || limit.kind === "daily") &&
      Number.isSafeInteger(limit.retryAt) && limit.retryAt > Date.now()) return limit;
}

export function savedLimit() {
  try { return activeLimit(JSON.parse(localStorage.getItem(limitKey) ?? "null")); }
  catch { return undefined; }
}

export async function readLimit(response: Response): Promise<TranslationLimit | undefined> {
  const body = await response.json().catch(() => null);
  const limit = activeLimit(body?.limit);
  if (limit || response.status !== 429) return limit;
  // A proxy or an older API may send a bare 429.
  const seconds = Number(response.headers.get("Retry-After"));
  return { kind: "rate", retryAt: Date.now() + (seconds > 0 ? seconds : 60) * 1000 };
}
