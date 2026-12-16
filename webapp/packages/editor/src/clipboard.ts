// Copy, cut and paste. Copy writes text/plain, text/html and the document's own DocxXML (so a paste
// back into Quiet keeps every block exactly); paste prefers DocxXML, then HTML, then text; pictures
// and files go to the backend (`putAsset`) and come in as blocks.
import type { EditorApi } from "./api";

export const DOCXML_MIME = "application/x-quiet-docxml";
/** Safari drops custom types from the system clipboard: the DocxXML also rides in the HTML. */
const MARK = "quiet-docxml:";

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));

/** What a copy puts on the clipboard: the text, and HTML carrying the DocxXML. */
const payload = (c: { text: string; html: string; docxml: string }) => ({ text: c.text, html: `<meta charset="utf-8"><!--${MARK}${b64(c.docxml)}-->${c.html}` });

export function onCopy(e: ClipboardEvent, api: EditorApi, cut: boolean) {
  const c = api.session.copy();
  e.preventDefault();
  if (!c || !e.clipboardData) return;
  const { text, html } = payload(c);
  e.clipboardData.setData("text/plain", text);
  e.clipboardData.setData("text/html", html);
  try { e.clipboardData.setData(DOCXML_MIME, c.docxml) } catch { /* not every browser takes custom types */ }
  if (cut) api.exec({ op: "backspace" });
}

/** A new picture (dropped, pasted or picked) takes 设置 › 编辑 › 插入图片的默认宽度 and 对齐方式 (image.rs
 *  size_new_image): its own size, or 25 / 50 / 75 / 100% of the page's text column as a share, so it
 *  shows so on every device; centred unless set to the left. */
export function newImageAttrs(api: EditorApi): string {
  const align = api.doc?.imageAlign === "left" ? "left" : "center";
  const part = ({ "25": 0.25, half: 0.5, "75": 0.75, fit: 1 } as Record<string, number>)[api.doc?.imageWidth ?? ""];
  const root = api.root();
  if (!part || !root) return ` align="${align}"`;
  const cs = getComputedStyle(root), page = root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return ` width="${Math.round(page * part)}" width-ratio="${part}" align="${align}"`;
}

export async function insertFiles(api: EditorApi, files: File[]) {
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    let src: string;
    if (api.backend && api.docPath) src = await api.backend.putAsset(api.docPath, f.name || "image.png", bytes);
    else src = URL.createObjectURL(f);
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const local = !/^(blob:|https?:)/.test(src);
    const docxml = f.type.startsWith("image/")
      ? `<img ${local ? "path" : "href"}="${esc(src)}"${newImageAttrs(api)}/>`
      : `<file ${local ? "path" : "href"}="${esc(src)}" name="${esc(f.name)}"/>`;
    api.exec({ op: "insertBlocks", docxml });
  }
}

export function onPaste(e: ClipboardEvent, api: EditorApi, plain: boolean) {
  const d = e.clipboardData;
  e.preventDefault();
  if (!d) return;
  const files = Array.from(d.files ?? []);
  if (files.length && !d.getData("text/plain")) { void insertFiles(api, files); return }
  const text = d.getData("text/plain");
  if (plain) { api.exec({ op: "paste", text }); return }
  let docxml = "";
  try { docxml = d.getData(DOCXML_MIME) } catch { /* */ }
  const html = d.getData("text/html");
  if (!docxml && html) { const m = new RegExp(`<!--${MARK}([A-Za-z0-9+/=]+)-->`).exec(html); if (m) docxml = unb64(m[1]!) }
  if (docxml) { api.exec({ op: "insertBlocks", docxml }); return }
  // 设置 › 编辑 › 粘贴其他应用的内容 › 只保留文字 (view.rs paste_with text_only): another app's text as ⌘⇧V's;
  // our own copies, pictures and files as ever
  if (api.doc?.pastePlain && text && !files.length) { api.exec({ op: "paste", text }); return }
  if (html) { api.exec({ op: "paste", html, text }); return }
  if (files.length) { void insertFiles(api, files); return }
  // Markdown-looking text goes through the Markdown reader
  if (/^(#{1,6} |[-*+] |\d+\. |> |```)/m.test(text)) { api.exec({ op: "paste", markdown: text, text }); return }
  api.exec({ op: "paste", text });
}

/** 剪切 / 复制 from a menu (右键菜单): no copy event to write into, so the async clipboard. */
export async function copyToClipboard(api: EditorApi, cut: boolean): Promise<boolean> {
  const c = api.session.copy();
  if (!c) return false;
  const { text, html } = payload(c);
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write)
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    else await navigator.clipboard.writeText(text);
  } catch { return false }
  if (cut) api.exec({ op: "backspace" });
  return true;
}

/** 粘贴 / 粘贴为纯文本 from a menu: what the clipboard holds, read with the browser's leave, goes the way
 *  a paste event does. */
export async function pasteFromClipboard(api: EditorApi, plain: boolean): Promise<boolean> {
  const dt = new DataTransfer();
  try {
    if (navigator.clipboard?.read) {
      for (const item of await navigator.clipboard.read()) {
        for (const type of item.types) {
          const b = await item.getType(type);
          if (type.startsWith("text/")) dt.setData(type, await b.text());
          else dt.items.add(new File([b], "pasted." + (type.split("/")[1] ?? "bin"), { type }));
        }
      }
    } else dt.setData("text/plain", await navigator.clipboard.readText());
  } catch { return false }
  onPaste(new ClipboardEvent("paste", { clipboardData: dt }), api, plain);
  return true;
}
