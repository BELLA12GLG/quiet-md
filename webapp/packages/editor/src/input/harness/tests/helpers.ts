import type { Page, CDPSession } from "@playwright/test";

export const texts = (p: Page) => p.evaluate(() => window.__q.texts());
export const domTexts = (p: Page) => p.evaluate(() => window.__q.session.roots().map(id => window.__q.view.readText(id)));
export const mod = (p: Page) => p.evaluate(() => /Mac/.test(navigator.platform) ? "Meta" : "Control");

/** Set to run against another page that exposes the same `window.__q` (L2's editor playground:
 *  QUIET_INPUT_URL=http://localhost:5190). It has no `doc=list` and its engine is the real one. */
export const external = !!process.env.QUIET_INPUT_URL;

export async function open(p: Page, query = "") {
  await p.goto(`/?${external ? query.replace(/&?debug=1/, "") : query}`);
  await p.waitForFunction(() => !!window.__q && window.__q.session.roots().length > 0);
}

/** Block ids as the tests number them: 1 is the first root block (the bench numbers from 1; another
 *  engine's ids are whatever it gives). */
export const nth = (p: Page, n: number) => p.evaluate(n => window.__q.session.roots()[n - 1], n);

/** The texts of the `replaceInBlock` ops sent, read from the trace (no engine keeps a log). */
export const replaced = (p: Page) => p.evaluate(() => window.__q.trace.filter(l => l.startsWith("op ") && l.includes('"replaceInBlock"')).map(l => JSON.parse(l.slice(3)).text as string));

/** Put the caret at `offset` in block `id` (through the DOM, as a click would). */
export async function caret(p: Page, n: number, offset: number, headN = n, headOffset = offset) {
  const id = await nth(p, n), headId = await nth(p, headN);
  await p.evaluate(([id, offset, hid, ho]) => {
    const root = window.__q.view.root;
    root.focus();
    const a = window.__q.view.domFromPos({ block: id!, offset: offset! })!, h = window.__q.view.domFromPos({ block: hid!, offset: ho! })!;
    document.getSelection()!.setBaseAndExtent(a.node, a.offset, h.node, h.offset);
  }, [id, offset, headId, headOffset]);
  // selectionchange is async
  await p.waitForTimeout(30);
}

/** A real IME composition through Chromium's CDP: each step is the marked text so far, `commit`
 *  the text it ends with. As Chrome does it, the DOM holds the marked text while composing. */
export async function cdpCompose(cdp: CDPSession, steps: string[], commit: string | null) {
  for (const s of steps) await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
  if (commit !== null) await cdp.send("Input.insertText", { text: commit });
}

export type Order = "chrome" | "safari" | "firefox" | "ios26" | "unmark";

/** A scripted composition for engines without a CDP IME (WebKit, Firefox): the events and DOM writes
 *  in the order that engine's IME sends them, the DOM edited as the engine edits it (the marked text
 *  replaced in place in the caret's text node). Each step is the marked text; `commit` ends it. */
export async function fakeCompose(p: Page, steps: string[], commit: string, order: Order) {
  await p.evaluate(([steps, commit, order]) => {
    const root = window.__q.view.root;
    const sel = document.getSelection()!;
    const ev = (type: string, init: Record<string, unknown>) => root.dispatchEvent(type.startsWith("composition") ? new CompositionEvent(type, { bubbles: true, ...init }) : new InputEvent(type, { bubbles: true, ...init }));
    // The engine composes where the selection is once compositionstart has run.
    ev("compositionstart", { data: "" });
    let node = sel.anchorNode!, start = sel.anchorOffset;
    if (node.nodeType !== Node.TEXT_NODE) {
      const t = document.createTextNode("");
      const ref = node.childNodes[start] ?? null;
      if (ref && ref.nodeName === "BR") node.insertBefore(t, ref); else node.insertBefore(t, ref);
      node = t; start = 0;
    }
    const text = node as Text;
    let len = 0;
    const put = (s: string) => {
      text.replaceData(start, len, s); len = s.length;
      sel.setBaseAndExtent(text, start + len, text, start + len);
    };
    for (const s of steps as string[]) {
      ev("compositionupdate", { data: s });
      ev("beforeinput", { inputType: "insertCompositionText", data: s, isComposing: true });
      put(s);
      ev("input", { inputType: "insertCompositionText", data: s, isComposing: true });
    }
    if (order === "safari") {
      // WebKit: the last update, compositionend, then the marked text deleted and inserted again.
      ev("compositionupdate", { data: commit });
      put(commit as string);
      ev("input", { inputType: "insertCompositionText", data: commit, isComposing: true });
      ev("compositionend", { data: commit });
      ev("beforeinput", { inputType: "deleteCompositionText", data: null, isComposing: false });
      text.replaceData(start, len, ""); len = 0;
      ev("input", { inputType: "deleteCompositionText", data: null, isComposing: false });
      ev("beforeinput", { inputType: "insertFromComposition", data: commit, isComposing: false });
      put(commit as string);
      ev("input", { inputType: "insertFromComposition", data: commit, isComposing: false });
    } else if (order === "ios26") {
      // iOS 26 Safari, measured on the simulator with the system pinyin and kana keyboards: the
      // marked text deleted and the pick inserted while still composing, compositionend last.
      ev("beforeinput", { inputType: "deleteCompositionText", data: null, isComposing: true });
      text.replaceData(start, len, ""); len = 0;
      sel.setBaseAndExtent(text, start, text, start);
      ev("input", { inputType: "deleteCompositionText", data: null, isComposing: true });
      ev("beforeinput", { inputType: "insertFromComposition", data: commit, isComposing: true });
      put(commit as string);
      ev("input", { inputType: "insertFromComposition", data: commit, isComposing: true });
      ev("compositionend", { data: commit });
    } else if (order === "firefox") {
      // Gecko: the committing input before compositionend.
      ev("beforeinput", { inputType: "insertCompositionText", data: commit, isComposing: true });
      put(commit as string);
      ev("input", { inputType: "insertCompositionText", data: commit, isComposing: true });
      ev("compositionend", { data: commit });
    } else {
      ev("beforeinput", { inputType: "insertCompositionText", data: commit, isComposing: true });
      put(commit as string);
      ev("input", { inputType: "insertCompositionText", data: commit, isComposing: true });
      ev("compositionend", { data: commit });
      if (order === "unmark") {
        // An IME that unmarks the syllable and then sends it again as plain text (#748's analysis):
        // the browser would insert it a second time unless the page cancels it.
        const be = new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: commit as string });
        if (root.dispatchEvent(be)) {
          const at = sel.focusOffset;
          text.insertData(at, commit as string);
          sel.setBaseAndExtent(text, at + (commit as string).length, text, at + (commit as string).length);
          ev("input", { inputType: "insertText", data: commit, isComposing: false });
        }
      }
    }
  }, [steps, commit, order] as const);
  await p.waitForTimeout(20);
}

/** iOS Korean without composition events (what #748 reports on iPhone): each jamo replaces the
 *  syllable before the caret through deleteContentBackward + insertText, or insertReplacementText. */
export async function iosKoreanReplace(p: Page, syllables: string[][]) {
  for (const steps of syllables) {
    let first = true;
    for (const s of steps) {
      if (first) { await p.keyboard.insertText(s); first = false; continue }
      // Replace the last syllable in place: select it and let the "keyboard" replace it.
      await p.evaluate((s) => {
        const sel = document.getSelection()!;
        const n = sel.focusNode as Text, o = sel.focusOffset;
        const root = window.__q.view.root;
        const r = new StaticRange({ startContainer: n, startOffset: o - 1, endContainer: n, endOffset: o });
        const be = new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertReplacementText", data: s, targetRanges: [r] });
        if (root.dispatchEvent(be)) {
          n.replaceData(o - 1, 1, s);
          sel.setBaseAndExtent(n, o - 1 + s.length, n, o - 1 + s.length);
          root.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: s }));
        }
      }, s);
    }
  }
}
