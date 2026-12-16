// The 组件库 page (the desktop's src/gallery, `scripts/components.sh`): a live instance of every
// component — clicks, keys, menus that open — then still states to compare; light, dark, or both
// side by side. URL: ?page=<name>&look=light|dark|pair&all=1 (every page one after another).
import "./gallery.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PAGES } from "./pages";
import { LookScope, Segmented, Toaster, TooltipProvider, cn, setDensity, watchScrollbars } from "../src";
import { setLang } from "../src/i18n";

type Mode = "light" | "dark" | "pair";
const q = new URLSearchParams(location.search);

function Gallery() {
  const [page, setPage] = useState(() => Math.max(0, PAGES.findIndex((p) => p.name === q.get("page"))));
  const [mode, setMode] = useState<Mode>(() => (q.get("look") as Mode) || "light");
  const all = q.has("all");
  useEffect(() => { document.documentElement.setAttribute("data-theme", mode === "dark" ? "dark" : "light") }, [mode]);
  useEffect(() => { setDensity(q.get("density") === "touch"); watchScrollbars() }, []);
  const p = PAGES[page]!;
  const shown = all ? PAGES : [p];
  const body = (look: "light" | "dark") => (
    <LookScope look={look} className="min-w-0 flex-1">
      {shown.map((x) => (
        <section key={x.name} className="flex flex-col gap-6 px-5 py-8 sm:px-8" data-page={x.name}>
          <header className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold">{x.name}</h2>
            <p className="text-sm text-muted-foreground">{x.note}</p>
          </header>
          <x.Page />
        </section>
      ))}
    </LookScope>
  );
  return (
    <TooltipProvider>
      {/* the desktop panel's frame: a header with the looks at its right, the list on the left under it */}
      <div className="flex min-h-dvh flex-col bg-background text-foreground">
        <header className={cn("top-0 z-20 flex h-[52px] shrink-0 items-center gap-3 border-b bg-background px-5", !all && "sticky")}>
          <span className="shrink-0 text-base whitespace-nowrap md:pl-14">组件库</span>
          <select aria-label="页面" className="h-8 rounded-md border border-input bg-field px-2 text-sm md:hidden" value={page} onChange={(e) => setPage(Number(e.target.value))}>
            {PAGES.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}
          </select>
          <Segmented className="ml-auto" value={mode} onValueChange={setMode} options={[{ value: "light", label: "浅色" }, { value: "dark", label: "深色" }, { value: "pair", label: "浅深对照" }]} />
        </header>
        <div className="flex min-h-0 flex-1">
          <nav className={cn("top-[52px] hidden w-[200px]", !all && "sticky h-[calc(100dvh-52px)]", "shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-2 md:flex")}> 
            {PAGES.map((x, i) => (
              <button key={x.name} onClick={() => setPage(i)}
                className={cn("flex h-8 shrink-0 items-center rounded-md px-2.5 text-left text-sm hover:bg-muted", i === page && !all && "bg-muted")}>{x.name}</button>
            ))}
          </nav>
          <main className="flex min-w-0 flex-1 flex-col">
            {mode === "pair" ? <div className="flex flex-1">{body("light")}{body("dark")}</div> : body(mode)}
          </main>
        </div>
      </div>
      <Toaster />
    </TooltipProvider>
  );
}

setLang((q.get("lang") as never) || "zh").finally(() => createRoot(document.getElementById("root")!).render(<StrictMode><Gallery /></StrictMode>));
