import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { studioServer } from "./plugin/studioServer.ts";

const studioRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(studioRoot, "../..");

export default defineConfig({
  plugins: [react(), studioServer({ repoRoot, studioRoot })],
  server: {
    port: 5178,
    host: "127.0.0.1",
    // The studio writes its own data here; a change there must not reload the page.
    watch: { ignored: ["**/.studio/**", "**/dist/**", "**/dist-static/**"] },
  },
  // Scan only the app entry, not the exported single-file HTML.
  optimizeDeps: { entries: ["index.html"] },
  build: { cssCodeSplit: false, assetsInlineLimit: 120_000 },
});
