import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const site = JSON.parse(readFileSync(new URL("../site.config.json", import.meta.url), "utf8"));

export default defineConfig({
  plugins: [
    react(),
    // index.html 의 %SITE_TITLE% 을 site.config.json 의 title 로
    { name: "site-title", transformIndexHtml: (html) => html.replaceAll("%SITE_TITLE%", site.title) },
  ],
  server: { port: 5181, proxy: { "/api": "http://127.0.0.1:8787" } },
  build: { chunkSizeWarningLimit: 1000 },
});
