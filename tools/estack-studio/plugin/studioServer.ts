import { createHash } from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin } from "vite";
import { handleTranslation } from "./translate.mjs";
import { buildSnapshot } from "./snapshot.ts";

interface Options {
  repoRoot: string;
  studioRoot: string;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, limit = 2 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Serves the skills as a snapshot, stores annotations and prompt requests in
 * `.studio/`, and pushes a `studio:changed` event over Vite's HMR channel when
 * a skill, eval case, or review file changes on disk.
 */
export function studioServer({ repoRoot, studioRoot }: Options): Plugin {
  const dataDir = path.join(studioRoot, ".studio");
  const annotationsFile = path.join(dataDir, "annotations.json");
  const requestsDir = path.join(dataDir, "requests");

  return {
    name: "estack-studio",
    apply: "serve",
    configureServer(server) {
      const watched = [path.join(repoRoot, "skills"), path.join(repoRoot, "evals"), path.join(studioRoot, "review")];
      server.watcher.add(watched);

      const changed = new Set<string>();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const onFs = (file: string) => {
        if (!watched.some((dir) => file.startsWith(dir + path.sep))) return;
        if (!/\.(md|ya?ml|json)$/.test(file)) return;
        changed.add(path.relative(repoRoot, file));
        clearTimeout(timer);
        timer = setTimeout(() => {
          server.ws.send({ type: "custom", event: "studio:changed", data: { files: [...changed] } });
          changed.clear();
        }, 120);
      };
      server.watcher.on("change", onFs);
      server.watcher.on("add", onFs);
      server.watcher.on("unlink", onFs);

      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (!url.pathname.startsWith("/api/")) return next();
        if (url.pathname === "/api/translate") {
          void handleTranslation(req, res, repoRoot, process.env.GEMINI_API_KEY);
          return;
        }

        void (async () => {
          try {
            if (url.pathname === "/api/snapshot" && req.method === "GET") {
              return sendJson(res, 200, buildSnapshot(repoRoot, studioRoot, url.searchParams.get("base") ?? "main", "local"));
            }
            // Notes carry a version (a hash of the file). A write names the version it was based on; if
            // another tab wrote since, it gets 409 with the current notes and merges instead of overwriting.
            const current = () => {
              const text = fs.existsSync(annotationsFile) ? fs.readFileSync(annotationsFile, "utf8") : "[]";
              return { items: JSON.parse(text) as unknown[], version: createHash("sha1").update(text).digest("hex").slice(0, 12) };
            };
            if (url.pathname === "/api/annotations" && req.method === "GET") {
              const { items, version } = current();
              res.setHeader("x-studio-version", version);
              return sendJson(res, 200, items);
            }
            if (url.pathname === "/api/annotations" && req.method === "POST") {
              const list = JSON.parse(await readBody(req));
              if (!Array.isArray(list)) return sendJson(res, 400, { error: "expected an array" });
              const expected = req.headers["if-match"];
              const now = current();
              if (typeof expected === "string" && expected !== now.version) return sendJson(res, 409, now);
              fs.mkdirSync(dataDir, { recursive: true });
              const text = JSON.stringify(list, null, 2) + "\n";
              fs.writeFileSync(annotationsFile, text);
              return sendJson(res, 200, { ok: true, version: createHash("sha1").update(text).digest("hex").slice(0, 12) });
            }
            if (url.pathname === "/api/requests" && req.method === "POST") {
              const { markdown } = JSON.parse(await readBody(req)) as { markdown?: unknown };
              if (typeof markdown !== "string" || !markdown.trim()) return sendJson(res, 400, { error: "expected markdown" });
              fs.mkdirSync(requestsDir, { recursive: true });
              const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
              // Two saves in the same second (two tabs) get different files; `wx` never overwrites.
              const file = path.join(requestsDir, `${stamp}-${Math.random().toString(36).slice(2, 6)}.md`);
              fs.writeFileSync(file, markdown, { flag: "wx" });
              return sendJson(res, 200, { path: path.relative(repoRoot, file) });
            }
            sendJson(res, 404, { error: "not found" });
          } catch (err) {
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
          }
        })();
      });
    },
  };
}
