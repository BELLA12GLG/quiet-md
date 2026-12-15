// Copy, cut and paste. Copy writes text/plain, text/html and the document's own DocxXML (so a paste
// back into Quiet keeps every block exactly); paste prefers DocxXML, then HTML, then text; pictures
// and files go to the backend (`putAsset`) and come in as blocks.
import type { EditorApi } from "./api";

export const DOCXML_MIME = "application/x-quiet-docxml";
/** Safari drops custom types from the system clipboard: the DocxXML also rides in the HTML. */
const MARK = "quiet-docxml:";

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));

export function onCopy(e: ClipboardEvent, api: EditorApi, cut: boolean) {
  const c = api.session.copy();
  e.preventDefault();
  if (!c || !e.clipboardData) return;
  e.clipboardData.setData("text/plain", c.text);
  e.clipboardData.setData("text/html", `<meta charset="utf-8"><!--${MARK}${b64(c.docxml)}-->${c.html}`);
  try { e.clipboardData.setData(DOCXML_MIME, c.docxml) } catch { /* not every browser takes custom types */ }
  if (cut) api.exec({ op: "backspace" });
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
      ? `<img ${local ? "path" : "href"}="${esc(src)}" align="left"/>`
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
  if (html) { api.exec({ op: "paste", html, text }); return }
  if (files.length) { void insertFiles(api, files); return }
  // Markdown-looking text goes through the Markdown reader
  if (/^(#{1,6} |[-*+] |\d+\. |> |```)/m.test(text)) { api.exec({ op: "paste", markdown: text, text }); return }
  api.exec({ op: "paste", text });
}
