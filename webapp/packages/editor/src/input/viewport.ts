// The on-screen keyboard and the caret. iOS Safari never resizes the layout viewport for the keyboard
// (it pans the visual viewport over it); Android Chrome resizes it only with
// `<meta name="viewport" content="…, interactive-widget=resizes-content">`. Both report the keyboard
// through `visualViewport`, so the keyboard's height is taken from there and published as the CSS
// variable `--keyboard-inset` (px) on <html>, with `data-keyboard="up"` while it is up: the keyboard
// bar sits on it and the editor pads its bottom by it. After every change and caret move the caret is
// scrolled into the part of the page the keyboard and the bar leave visible, as Feishu keeps it.

export interface KeyboardState { inset: number; up: boolean; viewportHeight: number; viewportTop: number }

/** Below this a difference between layout and visual viewport is a URL bar sliding, not a keyboard. */
const MIN_KEYBOARD = 120;

export function watchKeyboard(onChange?: (s: KeyboardState) => void): () => void {
  const vv = window.visualViewport;
  const html = document.documentElement;
  let last = -1;
  const update = () => {
    const h = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    // Layout viewport bottom minus visual viewport bottom: the keyboard (iOS) or 0 once the layout
    // viewport itself shrank (Android with resizes-content). A virtualKeyboard API answer wins.
    const vk = (navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRect } }).virtualKeyboard;
    const layout = document.documentElement.clientHeight;
    let inset = Math.max(0, Math.round(layout - (h + top)));
    if (vk && vk.boundingRect.height > 0) inset = Math.round(vk.boundingRect.height);
    const up = inset >= MIN_KEYBOARD || (focusedEditable() && matchMedia("(pointer: coarse)").matches && layout < screenHeight() * 0.7);
    if (inset !== last) {
      last = inset;
      html.style.setProperty("--keyboard-inset", `${up ? inset : 0}px`);
      html.style.setProperty("--visual-height", `${Math.round(h)}px`);
      html.style.setProperty("--visual-top", `${Math.round(top)}px`);
    }
    if (up) html.dataset.keyboard = "up"; else delete html.dataset.keyboard;
    onChange?.({ inset: up ? inset : 0, up, viewportHeight: h, viewportTop: top });
  };
  update();
  vv?.addEventListener("resize", update);
  vv?.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", update);
  return () => {
    vv?.removeEventListener("resize", update);
    vv?.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", update);
  };
}

const screenHeight = () => Math.max(window.screen?.height ?? 0, window.outerHeight || 0);
function focusedEditable(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || a.tagName === "INPUT" || a.tagName === "TEXTAREA");
}

/** The caret's rectangle on screen, or the start of its block's line when the range has none
 *  (a caret in an empty line has no client rects in WebKit). */
export function caretRect(): DOMRect | null {
  const s = document.getSelection();
  if (!s || !s.rangeCount) return null;
  const r = s.getRangeAt(0).cloneRange();
  r.collapse(s.focusNode === r.endContainer && s.focusOffset === r.endOffset ? false : true);
  const rects = r.getClientRects();
  if (rects.length) return rects[rects.length - 1]!;
  const n = r.startContainer;
  const el = (n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement) as HTMLElement | null;
  if (!el) return null;
  const child = el.childNodes[r.startOffset];
  const box = (child instanceof HTMLElement ? child : el).getBoundingClientRect();
  return new DOMRect(box.left, box.top, 1, Math.max(box.height, 16));
}

function scroller(el: HTMLElement): HTMLElement {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** Scroll so the caret sits at least `margin` px clear of the keyboard bar's top (`bottomReserve`:
 *  the bar's height) and of the visible top. Only scrolls when it is out of that band. */
export function keepCaretVisible(root: HTMLElement, bottomReserve = 0, margin = 24): void {
  const r = caretRect();
  if (!r) return;
  const vv = window.visualViewport;
  const top = vv ? vv.offsetTop : 0;
  const bottom = top + (vv ? vv.height : window.innerHeight) - bottomReserve;
  const sc = scroller(root);
  const scTop = sc === document.scrollingElement ? top : Math.max(top, sc.getBoundingClientRect().top);
  let dy = 0;
  if (r.bottom + margin > bottom) dy = r.bottom + margin - bottom;
  else if (r.top - margin < scTop) dy = r.top - margin - scTop;
  if (Math.abs(dy) < 1) return;
  if (sc === document.scrollingElement) window.scrollBy({ top: dy, behavior: "instant" as ScrollBehavior });
  else sc.scrollTop += dy;
}
