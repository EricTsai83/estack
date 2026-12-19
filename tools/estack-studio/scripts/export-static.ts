// Builds one self-contained HTML file with the current snapshot inlined.
// Run after `vite build` (see the `export` script in package.json).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSnapshot } from "../plugin/snapshot.ts";

const studioRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(studioRoot, "../..");
const hosted = process.argv.includes("--hosted");
const base = process.argv.slice(2).find(arg => arg !== "--hosted") ?? "main";
const dist = path.join(studioRoot, "dist");

let html = readFileSync(path.join(dist, "index.html"), "utf8");
const inlineScript = (s: string) => s.replace(/<\/script/gi, "<\\/script");

html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_m, href: string) => {
  const css = readFileSync(path.join(dist, href), "utf8");
  return `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>`;
});
html = html.replace(/<link rel="modulepreload"[^>]*>/g, "");

let entry = "";
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_m, src: string) => {
  entry = readFileSync(path.join(dist, src), "utf8");
  return "";
});
if (!entry) throw new Error("no module script found in dist/index.html");

const snapshot = JSON.stringify(buildSnapshot(repoRoot, studioRoot, base)).replace(/</g, "\\u003c");
// A function replacement: the content holds `$&` and `$'`, which a string replacement would expand.
html = html.replace(
  "</body>",
  () => `<script>window.__STUDIO_TRANSLATION__=${hosted};window.__STUDIO_SNAPSHOT__=${snapshot};</script>\n<script type="module">${inlineScript(entry)}</script>\n</body>`,
);

const outDir = path.join(studioRoot, "dist-static");
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, hosted ? "index.html" : "estack-studio.html");
writeFileSync(out, html);
console.log(`wrote ${path.relative(process.cwd(), out)} (${Math.round(html.length / 1024)} KB, base ${base})`);
