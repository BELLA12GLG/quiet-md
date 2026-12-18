// The shell's own page (L5's dev entry): the guides library in memory (MemoryBackend over fdl_core's
// Library in wasm), the real engine and L2's editor. ?lang=en|zh picks the guides and the interface;
// ?look=dark|light. `npx vite --config packages/shell/dev/vite.config.ts` (port 5195).
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { setLang } from "@quiet/ui/i18n";
import { Shell } from "../src/index";
import { MemoryBackend } from "../mock/memory-backend";
import { EditorSlot } from "../src/editor-slot";
import "./styles.css";

const q = new URLSearchParams(location.search);
const lang = q.get("lang") === "en" ? "en" : "zh";
if (q.get("fresh") === "1") { localStorage.removeItem("quiet.shell.prefs"); localStorage.removeItem("quiet.shell.tabs"); }
if (q.get("look") || q.get("lang")) { const p = JSON.parse(localStorage.getItem("quiet.shell.prefs") ?? "{}"); if (q.get("look")) p.look = q.get("look"); p.lang = lang; localStorage.setItem("quiet.shell.prefs", JSON.stringify(p)); }
await setLang(lang);
// ?tops=2: a second top-level folder (the English guides), for what wants more than one (their headings' order);
// ?tops=0: none, the sidebar's empty state
const backend = new MemoryBackend(q.get("tops") === "0" ? [] : [{ name: "Quiet Notes", bundle: `/guides/${lang}.bin`, assets: lang === "zh" ? "/guides/en.bin" : undefined },
  ...(q.get("tops") === "2" ? [{ name: "Work", bundle: "/guides/en.bin" }] : [])]);
(window as unknown as { __shell: unknown }).__shell = { backend };
createRoot(document.getElementById("root")!).render(<StrictMode><Shell backend={backend} Editor={EditorSlot} /></StrictMode>);
