// The input bench: the mock session and the smallest view with the real input layer and keyboard bar
// on top. `?theme=dark`, `?bar=1` (the keyboard bar without a keyboard), `?doc=empty|ko|list`.
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { attachInput, KeyBar, watchKeyboard, caretRect, type InputController } from "../../index";
import { MockSession } from "./mock-session";
import { View } from "./view";

const q = new URLSearchParams(location.search);
if (q.get("theme") === "dark" || (!q.get("theme") && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.classList.add("dark");

const docs: Record<string, ConstructorParameters<typeof MockSession>[0]> = {
  default: [["输入法测试", { t: "heading", level: 1, seqAuto: false }], "在这里输入中文、日本語、한국어 和 emoji 😀。", ["列表第一项", { t: "bullet" }], ["列表第二项", { t: "bullet" }], "最后一段。"],
  empty: [""],
  ko: [""],
  list: [["a", { t: "bullet" }], ["b", { t: "bullet" }]],
  long: Array.from({ length: 40 }, (_, i) => `第 ${i + 1} 段：键盘弹起时光标要留在可见区域里，不被键盘和工具条挡住。`),
};

declare global { interface Window { __q: { session: MockSession; view: View; controller: InputController; trace: string[]; texts(): string[] } } }

function Bench() {
  const ref = useRef<HTMLDivElement>(null);
  const [ctl, setCtl] = useState<{ controller: InputController; session: MockSession } | null>(null);
  const [trace, setTrace] = useState<string[]>([]);
  const [model, setModel] = useState<string[]>([]);
  useEffect(() => {
    const session = new MockSession(docs[q.get("doc") ?? "default"] ?? docs.default!);
    const view = new View(ref.current!, session);
    const lines: string[] = [];
    const reporting = q.get("report") === "1";
    let pending: string[] = [];
    const send = () => { if (!pending.length) return; const body = JSON.stringify({ t: Date.now(), ua: navigator.userAgent.slice(0, 60), trace: pending, model: session.texts(), dom: session.roots().map(id => view.readText(id)) }); pending = []; navigator.sendBeacon ? navigator.sendBeacon("/__report", body) : fetch("/__report", { method: "POST", body }) };
    let timer = 0;
    const controller = attachInput(view, { trace: l => {
      lines.push(l); if (lines.length > 400) lines.shift(); setTrace(lines.slice(-14));
      if (reporting) { pending.push(l); clearTimeout(timer); timer = window.setTimeout(send, 300) }
    } });
    view.composingBlock = () => controller.composingBlock;
    controller.onChange(() => setModel(session.texts()));
    if (reporting) watchKeyboard(k => { const vv = window.visualViewport!; pending.push(`kb up=${k.up} inset=${k.inset} vv=${Math.round(vv.height)}@${Math.round(vv.offsetTop)} layout=${document.documentElement.clientHeight} inner=${innerHeight} scrollY=${Math.round(scrollY)} focus=${document.activeElement?.id} caret=${JSON.stringify(caretRect()?.toJSON())} bar=${JSON.stringify(document.querySelector("[data-keybar]")?.getBoundingClientRect().toJSON())}`); clearTimeout(timer); timer = window.setTimeout(send, 300) });
    setModel(session.texts());
    window.__q = { session, view, controller, trace: lines, texts: () => session.texts() };
    setCtl({ controller, session });
    return () => controller.destroy();
  }, []);
  return (
    <div className="mx-auto max-w-[720px] px-5 pt-6 sm:pt-12">
      <div className="mb-4 text-[13px] text-muted-foreground">Quiet · 输入层测试台（L12）</div>
      <div id="editor" ref={ref} />
      {q.get("debug") !== "0" && (
        <div className="mt-6 space-y-2 border-t border-border pt-3 text-[12px] text-muted-foreground">
          <div id="model" className="font-mono whitespace-pre-wrap [overflow-wrap:anywhere]">{model.map((t, i) => `${i + 1}. ${JSON.stringify(t)}`).join("\n")}</div>
          <div id="trace" className="font-mono whitespace-pre-wrap [overflow-wrap:anywhere] opacity-70">{trace.join("\n")}</div>
        </div>
      )}
      {ctl && <KeyBar controller={ctl.controller} session={ctl.session} root={ref.current!} force={q.get("bar") === "1"} />}
    </div>
  );
}

createRoot(document.getElementById("app")!).render(<StrictMode><Bench /></StrictMode>);
