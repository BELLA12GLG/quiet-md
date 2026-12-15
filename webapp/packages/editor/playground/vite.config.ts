import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { quietBoardAssets } from "@quiet/board/vite";

// The editor playground: fixtures come from the repository (crates/core/tests/fixtures, shared-mock).
const repo = fileURLToPath(new URL("../../../..", import.meta.url));
export default defineConfig({ root: fileURLToPath(new URL(".", import.meta.url)), plugins: [react(), tailwind(), quietBoardAssets()], server: { port: 5190, fs: { allow: [repo] } }, build: { target: "es2022", rollupOptions: { input: { main: fileURLToPath(new URL("index.html", import.meta.url)), read: fileURLToPath(new URL("read.html", import.meta.url)) } } } });
