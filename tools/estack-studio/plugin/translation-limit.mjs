import { getCache } from "@vercel/functions";
import config from "../src/lib/translation-config.json" with { type: "json" };

// Gemini resets daily request quotas at midnight Pacific, including DST.
const pacificHour = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23",
});
function nextReset(now) {
  const hour = 3600_000;
  let at = now - now % hour + hour;
  while (pacificHour.format(at) !== "00") at += hour;
  return at;
}

export async function translationLimit(response, now = Date.now()) {
  // Return only the limit and deadline, never the provider's message or project details.
  const data = await response.json().catch(() => null);
  const error = data?.error;
  const details = Array.isArray(error?.details) ? error.details : [];
  const daily = /per[ _-]?day|daily|\brpd\b/i;
  const isDaily = daily.test(error?.message) || details.some(detail =>
    Array.isArray(detail?.violations) && detail.violations.some(v =>
      daily.test(v?.quotaId) || daily.test(v?.quotaMetric) || daily.test(v?.description)));
  if (isDaily) return { kind: "daily", retryAt: nextReset(now) };

  const header = response.headers.get("Retry-After");
  const retryAt = header && !/^\d+$/.test(header) ? Date.parse(header) : now + Number(header) * 1000;
  const waits = details.map(d => /^(\d+(?:\.\d+)?)s$/.exec(d?.retryDelay)?.[1]);
  const delay = Math.max(0, ...waits.map(seconds => Number(seconds) || 0));
  const deadline = Math.max(retryAt || 0, now + Math.ceil(delay) * 1000);
  return { kind: "rate", retryAt: deadline > now ? deadline : now + 60000 };
}

// Runtime Cache is regional. Keep a process-local fallback if it is unavailable.
const key = `estack:translation-limit:${config.model}`;
export function createLimitStore(cache) {
  let local;
  return {
    async read() {
      if (local?.retryAt > Date.now()) return local;
      try {
        const saved = await cache?.get(key);
        if (saved?.retryAt > Date.now()) local = saved;
      } catch { /* still allow translation if the cache is unavailable */ }
      return local?.retryAt > Date.now() ? local : null;
    },
    async save(limit) {
      if (local?.retryAt >= limit.retryAt) return local;
      local = limit;
      const ttl = Math.max(1, Math.ceil((limit.retryAt - Date.now()) / 1000));
      try { await cache?.set(key, limit, { ttl }); } catch { /* keep local fallback */ }
      return local;
    },
  };
}

export const limits = createLimitStore(process.env.VERCEL ? getCache() : null);
