// "Mermaid to Excalidraw", as the desktop's dialog (src/board/chrome/mermaid.rs, after upstream's
// TTDDialog Mermaid tab): the definition on the left, the preview on the right, 插入 and ⌘↩. The
// conversion is the desktop's: fdl_core::board::mermaid (its port of mermaid-to-excalidraw, laid
// out by pele-rs) in crates/web-parts' wasm, fetched when the dialog first opens; its skeletons go
// through Excalidraw's own `convertToExcalidrawElements` (what the Rust `transform` ports), and a
// diagram type it doesn't convert comes as Pele's picture, inserted as an image (PNG at 2×).
import { useEffect, useMemo, useRef, useState } from "react";
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Kbd, Textarea } from "@quiet/ui";
import { ArrowRightIcon as ArrowRight } from "@quiet/ui/icons";
import type { FileData } from "./convert";
import { BoardPicture, boardPicture, fontString, type Picture } from "./preview";
import { t } from "./strings";

/** `MERMAID_EXAMPLE`. */
const EXAMPLE = "flowchart TD\n A[Christmas] -->|Get money| B(Go shopping)\n B --> C{Let me think}\n C -->|One| D[Laptop]\n C -->|Two| E[iPhone]\n C -->|Three| F[Car]";
/** The last definition inserted (`EDITOR_LS_KEYS.MERMAID_TO_EXCALIDRAW`), kept while the page runs, as the desktop. */
let lastDef: string | null = null;

type Part = { board(def: string, measure: (text: string, size: number, family: number) => number): string };
let part: Promise<Part> | null = null;
/** crates/web-parts with `mermaid` (scripts/build-parts.sh): fetched once. */
export function mermaidPart(): Promise<Part> {
  part ??= (async () => {
    // @ts-ignore: built into wasm/ by scripts/build-parts.sh (not in git)
    const m = await import("../wasm/quiet_mermaid.js");
    await m.default();
    return m as unknown as Part;
  })();
  part.catch(() => { part = null });
  return part;
}

let ctx: CanvasRenderingContext2D | null = null;
function measure(text: string, size: number, family: number) {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * size * 0.55;
  ctx.font = fontString(size, family);
  return ctx.measureText(text).width;
}

/** Pele's SVG as a PNG data URL at `scale`. */
async function rasterize(svg: string, width: number, height: number, scale: number): Promise<string> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = Math.ceil(width * scale); c.height = Math.ceil(height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

async function sha1(s: string) {
  const h = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export type Converted = { skeletons: any[]; files: Record<string, FileData> };

/** A definition as element skeletons (and the picture's file for an unconverted type): the desktop's
 *  `mermaid_scene`, retried with `"` as `'` when it fails (`convertMermaidToExcalidraw`). */
export async function convertMermaid(def: string): Promise<Converted> {
  const p = await mermaidPart();
  const run = (d: string) => JSON.parse(p.board(d, measure)) as { Ok?: any; Err?: string };
  let r = run(def);
  if (r.Err != null && def.includes('"')) { const again = run(def.replaceAll('"', "'")); if (again.Ok) r = again }
  if (r.Err != null) throw new Error(r.Err);
  const ok = r.Ok;
  if (ok.Elements) return { skeletons: ok.Elements, files: {} };
  const { svg, width, height } = ok.Image;
  const url = await rasterize(svg, width, height, 2);
  const id = await sha1(url);
  const now = Date.now();
  return { skeletons: [{ type: "image", x: 0, y: 0, width, height, fileId: id, status: "saved" }], files: { [id]: { id, mimeType: "image/png", dataURL: url, created: now, lastRetrieved: now } } };
}

export function MermaidDialog({ lang, dark, onInsert, onClose }: { lang?: string; dark: boolean; onInsert(skeletons: any[], files: Record<string, FileData>): void; onClose(): void }) {
  const [def, setDef] = useState(lastDef ?? EXAMPLE);
  const [out, setOut] = useState<{ conv: Converted; pic: Picture | null } | { error: string } | null>(null);
  const seq = useRef(0);
  // every change draws the preview anew
  useEffect(() => {
    const n = ++seq.current;
    const id = setTimeout(async () => {
      try {
        const conv = await convertMermaid(def);
        const els = convertToExcalidrawElements(conv.skeletons, { regenerateIds: true });
        const scene = JSON.stringify({ elements: els, files: conv.files });
        const pic = await boardPicture(scene, dark, { backend: null, docPath: null });
        if (n === seq.current) setOut({ conv, pic });
      } catch (e) { if (n === seq.current) setOut({ error: String((e as Error)?.message ?? e) }) }
    }, 120);
    return () => clearTimeout(id);
  }, [def, dark]);
  const can = !!out && "conv" in out;
  const insert = () => { if (out && "conv" in out) { lastDef = def; onInsert(out.conv.skeletons, out.conv.files) } };
  const mac = useMemo(() => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform), []);
  const h = typeof window !== "undefined" ? Math.min(480, Math.max(200, window.innerHeight - 320)) : 400;
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent className="qb-dialog w-[1000px] sm:max-w-[min(1000px,calc(100%-2rem))]" onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); insert() } e.stopPropagation() }}>
        <DialogHeader>
          <DialogTitle>{t(lang, "Mermaid 至 Excalidraw", "Mermaid to Excalidraw")}</DialogTitle>
          <DialogDescription>{t(lang, "流程图会转换成画板元素，其他类型的图以图片插入。", "Flowcharts are converted to board elements. Other types are inserted as an image.")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 sm:flex-row">
          <Textarea autoFocus value={def} onChange={e => setDef(e.target.value)} spellCheck={false} className="min-w-0 flex-1 resize-none font-mono text-xs" style={{ height: h }} />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="relative overflow-hidden rounded-[var(--g-area-r)] border border-border" style={{ height: h, background: out && "pic" in out && out.pic ? out.pic.background : undefined }}>
              {out && "error" in out ? <div className="p-4 font-mono text-xs text-destructive">{out.error}</div>
                : out?.pic ? <BoardPicture pic={out.pic} /> : null}
            </div>
            <div className="flex items-center gap-3">
              <Button disabled={!can} onClick={insert}>{t(lang, "插入", "Insert")}<ArrowRight /></Button>
              <span className="flex items-center gap-1"><Kbd>{mac ? "⌘" : "Ctrl"}</Kbd><Kbd>↩</Kbd></span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
