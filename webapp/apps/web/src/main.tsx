// The web app's entry: the interface language, the browser backend (its library and sync workers,
// the guides on a first visit), the offline service worker, then the app.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { preferredLang, setLang } from "@quiet/ui/i18n";
import { WebBackend } from "@quiet/backend-web";
import { registerOffline } from "@quiet/backend-web/offline";
import { App } from "./App";
import { savedLang } from "@quiet/shell";

const q = new URLSearchParams(location.search);
const lang = savedLang() ?? preferredLang();
await setLang(lang);
// the library worker index.html made already, its wasm and the guides on their way (vite.config.ts `earlyLibrary`)
const early = (window as { quietLibrary?: Worker }).quietLibrary;
const backend = new WebBackend({ lang, guides: "/guides/{lang}.bin", library: q.get("library"), ...(early && { libraryWorker: () => early }) });
// the offline shell's worker fetches the whole build into its cache: only once the library is up
// (its wasm and the guides fetched), so a first visit doesn't wait behind it
if (import.meta.env.PROD) void backend.ready().then(() => registerOffline(), () => registerOffline());
else Object.assign(window, { quiet: backend });

createRoot(document.getElementById("root")!).render(<StrictMode><App backend={backend} /></StrictMode>);
