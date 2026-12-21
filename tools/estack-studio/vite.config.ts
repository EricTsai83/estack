import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { buildSnapshot } from "./plugin/snapshot.ts";
import { studioServer } from "./plugin/studioServer.ts";

const studioRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(studioRoot, "../..");

export default defineConfig({
  publicDir: path.join(repoRoot, "assets"),
  plugins: [
    react(),
    studioServer({ repoRoot, studioRoot }),
    {
      name: "studio-public-snapshot",
      apply: "build",
      transformIndexHtml() {
        // Keep skill text inside the script even when a document contains </script>.
        const data = JSON.stringify(buildSnapshot(repoRoot, studioRoot)).replace(/</g, "\\u003c");
        return [{ tag: "script", children: `window.__STUDIO_SNAPSHOT__=${data};`, injectTo: "head" }];
      },
    },
  ],
  optimizeDeps: { entries: ["index.html"] },
  server: {
    port: 5178,
    host: "127.0.0.1",
    // The studio writes its own data here; a change there must not reload the page.
    watch: { ignored: ["**/.studio/**", "**/dist/**", "**/dist-static/**"] },
  },
});
