import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// The editor playground: fixtures come from the repository (crates/core/tests/fixtures, shared-mock).
const repo = fileURLToPath(new URL("../../../..", import.meta.url));
export default defineConfig({ root: fileURLToPath(new URL(".", import.meta.url)), plugins: [react(), tailwind()], server: { port: 5190, fs: { allow: [repo] } }, build: { target: "es2022" } });
