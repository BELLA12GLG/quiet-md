// The editor's own input layer, used until L12's `src/input/` lands (and as the reference for what
// an InputController must do): `beforeinput` → Ops for typing and deleting, and IME composition
// read back from the DOM and committed with `replaceInBlock` when it ends.
import type { BlockId, Op } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { InputController } from "./api";

export function modelText(host: Parameters<InputController>[0], id: BlockId): string {
  const s = host.api.session;
  return (id === TITLE ? s.title() : s.block(id).spans).map(x => x.text).join("");
}

export const basicInput: InputController = host => {
  const root = host.root;
  let composing: BlockId | null = null;

  const fromRanges = (e: InputEvent) => {
    // a replacement (spell-check, autocorrect, a phone's suggestion) names its range
    const r = e.getTargetRanges?.()[0];
    if (!r) return;
    const a = host.domToPos(r.startContainer, r.startOffset), b = host.domToPos(r.endContainer, r.endOffset);
    if (a && b) host.exec({ op: "select", selection: { anchor: a, head: b } });
  };

  const onBefore = (e: InputEvent) => {
    if (composing != null || e.inputType === "insertCompositionText") return;
    const run = (op: Op) => { e.preventDefault(); host.exec(op) };
    switch (e.inputType) {
      case "insertText": case "insertReplacementText": {
        e.preventDefault();
        if (e.inputType === "insertReplacementText") fromRanges(e);
        const text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
        if (text) host.exec({ op: "insertText", text });
        return;
      }
      case "insertParagraph": return run({ op: "enter" });
      case "insertLineBreak": return run({ op: "softBreak" });
      case "deleteContentBackward": return run({ op: "backspace" });
      case "deleteContentForward": return run({ op: "deleteForward" });
      case "deleteWordBackward": return run({ op: "deleteWordBack" });
      case "deleteWordForward": case "deleteContent": e.preventDefault(); fromRanges(e); host.exec({ op: "backspace" }); return;
      case "deleteSoftLineBackward": case "deleteHardLineBackward": return run({ op: "deleteToStart" });
      case "historyUndo": return run({ op: "undo" });
      case "historyRedo": return run({ op: "redo" });
      case "formatBold": return run({ op: "toggleMark", mark: "bold" });
      case "formatItalic": return run({ op: "toggleMark", mark: "italic" });
      case "formatUnderline": return run({ op: "toggleMark", mark: "underline" });
      case "formatStrikeThrough": return run({ op: "toggleMark", mark: "strike" });
      // paste, drop and cut have their own events
      default: e.preventDefault();
    }
  };

  const onStart = () => {
    const sel = host.selection();
    if (sel.anchor.block !== sel.head.block || sel.anchor.offset !== sel.head.offset) host.exec({ op: "backspace" });
    composing = host.selection().head.block;
    host.setComposing(true, composing);
  };
  const onEnd = () => {
    const id = composing;
    composing = null;
    if (id == null) { host.setComposing(false); return }
    const dom = host.readBlockText(id) ?? "", model = modelText(host, id);
    host.setComposing(false);
    let a = 0;
    while (a < dom.length && a < model.length && dom[a] === model[a]) a++;
    let z = 0;
    while (z < dom.length - a && z < model.length - a && dom[dom.length - 1 - z] === model[model.length - 1 - z]) z++;
    const caret = host.readDomSelection();
    host.redraw(id);
    if (dom !== model) host.exec({ op: "replaceInBlock", block: id, from: a, to: model.length - z, text: dom.slice(a, dom.length - z) });
    if (caret && caret.head.block === id) host.exec({ op: "select", selection: caret });
  };

  root.addEventListener("beforeinput", onBefore);
  root.addEventListener("compositionstart", onStart);
  root.addEventListener("compositionend", onEnd);
  return () => {
    root.removeEventListener("beforeinput", onBefore);
    root.removeEventListener("compositionstart", onStart);
    root.removeEventListener("compositionend", onEnd);
  };
};
