// What the inline objects share: replacing an object in place, a toast with a console fallback, and the link rule of the button's 超链接地址.
import type { InlineObject } from "@quiet/core";
import type { BlockHost } from "../host";

/** The object at `offset` replaced by `object` in place (the engine's `setInline`: its marks kept,
 *  one undo step, the caret where it was). */
export function replaceObject(editor: BlockHost, block: number, offset: number, object: InlineObject) {
  editor.exec({ op: "setInline", block, offset, object });
}

export function toast(editor: BlockHost, text: string, kind: "info" | "success" | "error" = "info") {
  if (editor.toast) editor.toast(text, kind);
  else console.info(`[${kind}] ${text}`);
}

// ---- links (src/editor/link.rs, `is_link_input` / `normalize`, the same rules in JS regex)
const PROTO = "(?:https?|s?ftp|ftps|nfs|vscode|svn|git)";
const PCT = "%[0-9a-f]{2}";
const PORT = "(?::[0-9]{2,5})?";
const TLD = "[a-z\\-]{2,15}";
const IPV4 = "(?:(?:[0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\\.){3}(?:2[0-4][0-9]|25[0-5]|1[0-9]{2}|[1-9][0-9]|[0-9])";
const LABELS = "(?:[\\-A-Z0-9_+~#@]+\\.)+";
const HOST = "[\\-A-Z0-9_+#@]+";
const TAIL = `(?:[/#?](?:[\\-A-Z0-9@:_+.~#?&'/=;$,!*\\[\\](){}^|<>]|${PCT})*(?:[\\-A-Z0-9&@#/=~()_|]|${PCT})?)?`;
const L = `\\b${TAIL}`;
const INPUT_RE = new RegExp(`^(?:(?:${PROTO}://)?${LABELS}${TLD}${PORT}${L}|(?:(?:${PROTO}://)?localhost${PORT}|${PROTO}://${IPV4}${PORT})${L}|${PROTO}://${HOST}${PORT}${TAIL}|${PROTO}://${HOST}${PORT}${L})$`, "i");
const EMAIL_RE = /^(?:mailto:)?[0-9A-Za-z_.!#$%&'*+,\-./=?^`{|}~]+@[A-Za-z0-9_.\-]+\.[a-z\-]{2,15}$/i;
const SCHEME_RE = new RegExp(`^(?:${PROTO}|mailto):`, "i");

export const isLinkInput = (s: string) => (!/^data:/i.test(s) && EMAIL_RE.test(s)) || INPUT_RE.test(s);
/** `normalize`: the scheme a bare address lacks. */
export const normalizeLink = (s: string) => SCHEME_RE.test(s) ? s : EMAIL_RE.test(s) ? `mailto:${s}` : `http://${s}`;
/** `openable`: only web pages, mail and VS Code links open. */
export const openable = (url: string) => /^(https?|mailto|vscode):/i.test(url) && !/[\u0000-\u001f]/.test(url);
