import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin } from "vite";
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
    name: "factory-studio",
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

        void (async () => {
          try {
            if (url.pathname === "/api/snapshot" && req.method === "GET") {
              return sendJson(res, 200, buildSnapshot(repoRoot, studioRoot, url.searchParams.get("base") ?? "main"));
            }
            if (url.pathname === "/api/annotations" && req.method === "GET") {
              const list = fs.existsSync(annotationsFile) ? JSON.parse(fs.readFileSync(annotationsFile, "utf8")) : [];
              return sendJson(res, 200, list);
            }
            if (url.pathname === "/api/annotations" && req.method === "POST") {
              const list = JSON.parse(await readBody(req));
              if (!Array.isArray(list)) return sendJson(res, 400, { error: "expected an array" });
              fs.mkdirSync(dataDir, { recursive: true });
              fs.writeFileSync(annotationsFile, JSON.stringify(list, null, 2) + "\n");
              return sendJson(res, 200, { ok: true });
            }
            if (url.pathname === "/api/requests" && req.method === "POST") {
              const { markdown } = JSON.parse(await readBody(req)) as { markdown?: unknown };
              if (typeof markdown !== "string" || !markdown.trim()) return sendJson(res, 400, { error: "expected markdown" });
              fs.mkdirSync(requestsDir, { recursive: true });
              const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
              const file = path.join(requestsDir, `${stamp}.md`);
              fs.writeFileSync(file, markdown);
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
